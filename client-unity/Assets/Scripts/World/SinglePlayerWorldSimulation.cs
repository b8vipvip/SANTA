using System;
using System.Collections.Generic;
using UnityEngine;

namespace Santa.Client.World
{
    public static class SinglePlayerWorldSimulation
    {
        private const int MaxEvents = 256;
        private const int MaxLedgerEntries = 512;
        private const int NpcsPerCity = 12;

        private static readonly string[] Names =
        {
            "林晓", "陈宇", "周宁", "许安", "沈悦", "顾晨", "苏晴", "陆川",
            "唐可", "叶青", "程远", "宋瑶", "何嘉", "白露", "方宁", "江屿",
            "罗敏", "郑凯", "秦月", "韩松", "梁夏", "邵文", "温岚", "季航"
        };

        private static readonly string[] Occupations =
        {
            "retail_associate", "food_service", "warehouse_assistant", "office_clerk",
            "service_worker", "student", "unemployed"
        };

        public static string GetInitialWorldTime()
        {
            return LoadEconomySeed().initialWorldTime;
        }

        private static SinglePlayerEconomySeed LoadEconomySeed()
        {
            var asset = Resources.Load<TextAsset>("WorldData/singleplayer-economy-seed");
            if (asset == null) throw new InvalidOperationException("The offline economy seed asset is missing.");
            var seed = JsonUtility.FromJson<SinglePlayerEconomySeed>(asset.text);
            if (seed == null || seed.countries == null || seed.countries.Length != 24 ||
                seed.cities == null || seed.cities.Length != 24 || seed.currencies == null ||
                seed.markets == null || seed.markets.Length < 5 || seed.tradeFlows == null)
                throw new InvalidOperationException("The offline economy seed is incomplete or has an unsupported version.");
            return seed;
        }

        public static SinglePlayerWorldState CreateInitial(long seed, CityBlockoutFile maps, SinglePlayerCharacterData player)
        {
            var source = LoadEconomySeed();
            var startTime = DateTime.Parse(source.initialWorldTime, System.Globalization.CultureInfo.InvariantCulture,
                System.Globalization.DateTimeStyles.RoundtripKind);
            var world = new SinglePlayerWorldState
            {
                schemaVersion = 1,
                economySchemaVersion = 1,
                randomState = Math.Max(1, seed & 0x7fffffffL),
                simulationTick = 0,
                worldTime = startTime.ToString("O", System.Globalization.CultureInfo.InvariantCulture),
                ledgerSequence = 0,
                dayIndex = 0,
                hourOfDay = startTime.Hour,
                lastSimulationUtc = DateTime.UtcNow.ToString("O", System.Globalization.CultureInfo.InvariantCulture),
                markets = BuildMarkets(source),
                countries = BuildCountries(source),
                currencies = BuildCurrencies(source),
                tradeFlows = BuildTradeFlows(source),
                tradeAccounts = BuildTradeAccounts(source),
                monetaryAuthorities = BuildMonetaryAuthorities(source),
                fiscalAccounts = BuildFiscalAccounts(source),
                politics = BuildPolitics(source),
                cities = BuildCities(source, maps, player),
                npcs = Array.Empty<SinglePlayerNpcState>(),
                events = Array.Empty<SinglePlayerWorldEventState>(),
                ledger = Array.Empty<SinglePlayerEconomyLedgerEntry>()
            };
            world.npcs = BuildNpcs(source, maps, ref world.randomState);
            return world;
        }

        private static SinglePlayerMarketState[] BuildMarkets(SinglePlayerEconomySeed seed)
        {
            var result = new SinglePlayerMarketState[seed.markets.Length];
            for (var i = 0; i < seed.markets.Length; i++)
            {
                var item = seed.markets[i];
                var price = Math.Max(1L, (long)Math.Round(item.basePriceGcu * 100d));
                result[i] = new SinglePlayerMarketState
                {
                    marketId = item.id,
                    displayName = item.name,
                    basePriceGcuMinor = price,
                    currentPriceGcuMinor = price,
                    supplyUnits = item.supplyUnits,
                    demandUnits = item.demandUnits,
                    inventoryUnits = item.inventoryUnits,
                    targetInventoryUnits = item.targetInventoryUnits,
                    volatilityBps = Mathf.Clamp(Mathf.RoundToInt(item.volatility * 10000f), 1, 1000)
                };
            }
            return result;
        }

        private static SinglePlayerCountryEconomyState[] BuildCountries(SinglePlayerEconomySeed seed)
        {
            var result = new SinglePlayerCountryEconomyState[seed.countries.Length];
            for (var i = 0; i < seed.countries.Length; i++)
            {
                var item = seed.countries[i];
                var macro = item.macro;
                result[i] = new SinglePlayerCountryEconomyState
                {
                    countryId = item.id, name = item.name, currencyId = item.currencyId,
                    population = item.population, gdpGcuMinor = GcuBillionToMinor(item.gdpGcuBillion),
                    growthBps = PercentToBps(macro.growthPct), inflationBps = PercentToBps(macro.inflationPct),
                    unemploymentBps = PercentToBps(macro.unemploymentPct), policyRateBps = PercentToBps(macro.policyRatePct),
                    debtToGdpBps = PercentToBps(macro.debtToGdpPct),
                    tradeBalanceGcuMinor = GcuBillionToMinor(macro.tradeBalanceGcuBillion),
                    foreignReservesGcuMinor = GcuBillionToMinor(macro.foreignReservesGcuBillion),
                    riskBps = Mathf.RoundToInt(macro.riskIndex * 100f),
                    energyImportShareBps = Mathf.RoundToInt(macro.energyImportShare * 10000f),
                    importShareBps = Mathf.RoundToInt(macro.importShare * 10000f)
                };
            }
            return result;
        }

        private static SinglePlayerCurrencyState[] BuildCurrencies(SinglePlayerEconomySeed seed)
        {
            var result = new SinglePlayerCurrencyState[seed.currencies.Length];
            for (var i = 0; i < seed.currencies.Length; i++)
            {
                var item = seed.currencies[i];
                var rate = Math.Max(1L, (long)Math.Round(item.fxToGcu * 1000000d));
                result[i] = new SinglePlayerCurrencyState
                {
                    currencyId = item.id, countryId = item.countryId,
                    fxRateToGcuMicros = rate, baseFxRateToGcuMicros = rate
                };
            }
            return result;
        }

        private static SinglePlayerTradeFlowState[] BuildTradeFlows(SinglePlayerEconomySeed seed)
        {
            var result = new SinglePlayerTradeFlowState[seed.tradeFlows.Length];
            for (var i = 0; i < seed.tradeFlows.Length; i++)
            {
                var item = seed.tradeFlows[i];
                result[i] = new SinglePlayerTradeFlowState
                {
                    flowId = item.id, exporterCountryId = item.exporterCountryId,
                    importerCountryId = item.importerCountryId, commodityMarketId = item.commodityMarketId,
                    quantityUnits = item.quantityUnits, settlementCurrencyId = item.settlementCurrencyId,
                    tariffBps = item.tariffBps, freightIndexBps = Mathf.RoundToInt(item.freightIndex * 10000f)
                };
            }
            return result;
        }

        private static SinglePlayerTradeAccountState[] BuildTradeAccounts(SinglePlayerEconomySeed seed)
        {
            var result = new SinglePlayerTradeAccountState[seed.countries.Length];
            for (var i = 0; i < seed.countries.Length; i++)
                result[i] = new SinglePlayerTradeAccountState { countryId = seed.countries[i].id };
            return result;
        }

        private static SinglePlayerMonetaryAuthorityState[] BuildMonetaryAuthorities(SinglePlayerEconomySeed seed)
        {
            var result = new SinglePlayerMonetaryAuthorityState[seed.monetaryAuthorities.Length];
            for (var i = 0; i < seed.monetaryAuthorities.Length; i++)
            {
                var item = seed.monetaryAuthorities[i];
                result[i] = new SinglePlayerMonetaryAuthorityState
                {
                    countryId = item.countryId, policyRateBps = PercentToBps(item.policyRatePct),
                    inflationTargetBps = PercentToBps(item.inflationTargetPct),
                    foreignReservesGcuMinor = GcuBillionToMinor(item.foreignReservesGcuBillion)
                };
            }
            return result;
        }

        private static SinglePlayerFiscalAccountState[] BuildFiscalAccounts(SinglePlayerEconomySeed seed)
        {
            var result = new SinglePlayerFiscalAccountState[seed.fiscalAccounts.Length];
            for (var i = 0; i < seed.fiscalAccounts.Length; i++)
            {
                var item = seed.fiscalAccounts[i];
                result[i] = new SinglePlayerFiscalAccountState
                {
                    countryId = item.countryId,
                    annualRevenueGcuMinor = GcuBillionToMinor(item.annualRevenueGcuBillion),
                    annualSpendingGcuMinor = GcuBillionToMinor(item.annualSpendingGcuBillion),
                    debtGcuMinor = GcuBillionToMinor(item.debtGcuBillion),
                    treasuryCashGcuMinor = GcuBillionToMinor(item.treasuryCashGcuBillion)
                };
            }
            return result;
        }

        private static SinglePlayerPoliticalState[] BuildPolitics(SinglePlayerEconomySeed seed)
        {
            var result = new SinglePlayerPoliticalState[seed.countries.Length];
            for (var i = 0; i < seed.countries.Length; i++)
            {
                var country = seed.countries[i];
                var coalition = FindGoverningCoalition(seed, country.id);
                var election = FindElection(seed, country.id);
                result[i] = new SinglePlayerPoliticalState
                {
                    countryId = country.id,
                    confidenceBps = Mathf.RoundToInt((coalition != null ? coalition.confidenceIndex : country.government.confidenceIndex) * 100f),
                    nextElectionAt = election != null ? election.nextElectionAt : string.Empty,
                    electionStatus = election != null ? election.status : "unscheduled"
                };
            }
            return result;
        }

        private static SinglePlayerCityEconomyState[] BuildCities(SinglePlayerEconomySeed seed, CityBlockoutFile maps, SinglePlayerCharacterData player)
        {
            var result = new SinglePlayerCityEconomyState[seed.cities.Length];
            for (var i = 0; i < seed.cities.Length; i++)
            {
                var item = seed.cities[i];
                var blockout = FindBlockout(maps, item.id);
                var country = FindSeedCountry(seed, item.countryId);
                var currencyId = player != null && player.currentCityId == item.id && !string.IsNullOrWhiteSpace(player.currencyId)
                    ? player.currencyId : item.currencyId;
                result[i] = new SinglePlayerCityEconomyState
                {
                    cityId = item.id,
                    cityName = blockout != null && !string.IsNullOrWhiteSpace(blockout.cityName) ? blockout.cityName : item.name,
                    countryId = item.countryId,
                    currencyId = currencyId,
                    population = item.population,
                    energyIntensityBps = Mathf.RoundToInt(item.energyIntensity * 10000f),
                    importShareBps = Mathf.RoundToInt(item.importShare * 10000f),
                    localPriceIndexBps = Mathf.RoundToInt(item.localCostIndex * 100f),
                    wageIndexBps = Mathf.RoundToInt(item.wageIndex * 100f),
                    unemploymentBps = country != null ? PercentToBps(country.macro.unemploymentPct) : 500,
                    gdpGcuMinor = item.population * 850000L,
                    treasuryGcuMinor = item.population * 4200L
                };
            }
            return result;
        }

        private static SinglePlayerNpcState[] BuildNpcs(SinglePlayerEconomySeed seed, CityBlockoutFile maps, ref long randomState)
        {
            var npcs = new List<SinglePlayerNpcState>();
            var playableIndex = 0;
            foreach (var seedCity in seed.cities)
            {
                var blockout = FindBlockout(maps, seedCity.id);
                if (!seedCity.playable && blockout == null) continue;
                var spawn = FindPoi(blockout, "spawn", new Vector2(260f, 280f));
                var market = FindPoi(blockout, "market", new Vector2(740f, 1430f));
                var employment = FindPoi(blockout, "employment", new Vector2(260f, 1430f));
                var school = FindPoi(blockout, "school", new Vector2(1220f, 280f));
                for (var i = 0; i < NpcsPerCity; i++)
                {
                    var occupation = Occupations[i % Occupations.Length];
                    var homeX = spawn.x + ((i % 4) - 1.5f) * 24f;
                    var homeZ = spawn.y + ((i / 4) - 1f) * 28f;
                    var work = occupation == "student" ? school : occupation == "retail_associate" || occupation == "food_service" ? market : employment;
                    var workX = work.x + ((i % 4) - 1.5f) * 32f;
                    var workZ = work.y + ((i / 4) - 1f) * 26f;
                    var wageIndex = Mathf.RoundToInt(seedCity.wageIndex * 100f);
                    var wallet = 45000L + NextRandom(ref randomState, 180000);
                    var wage = occupation == "unemployed" || occupation == "student" ? 0L : (4200L + (i % 5) * 650L) * wageIndex / 10000L;
                    var npc = new SinglePlayerNpcState
                    {
                        npcId = seedCity.id + "_npc_" + (i + 1).ToString("D2"),
                        displayName = Names[(i + playableIndex * 3) % Names.Length],
                        cityId = seedCity.id,
                        occupationId = occupation,
                        scheduleProfile = i % 5 == 0 ? "late_shift" : "day_shift",
                        currentAction = "home",
                        homeX = homeX, homeZ = homeZ, workX = workX, workZ = workZ,
                        x = homeX, z = homeZ,
                        walletBalanceMinor = wallet,
                        dailyWageMinor = wage,
                        lastPaidDay = -1,
                        hungerBps = 1800 + NextRandom(ref randomState, 1200),
                        energyBps = 7800 + NextRandom(ref randomState, 1800),
                        socialBps = 4500 + NextRandom(ref randomState, 3000),
                        relationships = Array.Empty<SinglePlayerNpcRelationship>()
                    };
                    if (blockout != null && blockout.boundsMeters != null)
                    {
                        npc.homeX = Mathf.Clamp(npc.homeX, 20f, blockout.boundsMeters.width - 20f);
                        npc.homeZ = Mathf.Clamp(npc.homeZ, 20f, blockout.boundsMeters.height - 20f);
                        npc.workX = Mathf.Clamp(npc.workX, 20f, blockout.boundsMeters.width - 20f);
                        npc.workZ = Mathf.Clamp(npc.workZ, 20f, blockout.boundsMeters.height - 20f);
                        npc.x = npc.homeX; npc.z = npc.homeZ;
                    }
                    npcs.Add(npc);
                }
                playableIndex++;
            }

            for (var i = 0; i < npcs.Count; i++)
            {
                var peers = new List<SinglePlayerNpcRelationship>();
                for (var j = 0; j < npcs.Count; j++)
                {
                    if (i == j || npcs[j].cityId != npcs[i].cityId) continue;
                    if (peers.Count >= 2) break;
                    peers.Add(new SinglePlayerNpcRelationship { otherNpcId = npcs[j].npcId, affinityBps = 4200 + ((i + j) % 5) * 300 });
                }
                npcs[i].relationships = peers.ToArray();
            }
            return npcs.ToArray();
        }

        private static SinglePlayerSeedCountry FindSeedCountry(SinglePlayerEconomySeed seed, string id)
        {
            foreach (var item in seed.countries) if (item.id == id) return item;
            return null;
        }

        private static SinglePlayerSeedPoliticalCoalition FindGoverningCoalition(SinglePlayerEconomySeed seed, string countryId)
        {
            foreach (var item in seed.politicalCoalitions)
                if (item.countryId == countryId && item.coalitionType == "governing") return item;
            return null;
        }

        private static SinglePlayerSeedElection FindElection(SinglePlayerEconomySeed seed, string countryId)
        {
            foreach (var item in seed.electionSchedules) if (item.countryId == countryId) return item;
            return null;
        }

        private static long GcuBillionToMinor(double value) => Math.Max(0L, (long)Math.Round(value * 100000000000d));
        private static int PercentToBps(float value) => Mathf.RoundToInt(value * 100f);

        public static void EnsureInitialized(SinglePlayerSaveData save, CityBlockoutFile maps)
        {
            if (save == null) throw new ArgumentNullException(nameof(save));
            if (save.worldState == null || save.worldState.schemaVersion != 1 ||
                save.worldState.markets == null || save.worldState.cities == null || save.worldState.npcs == null)
            {
                save.worldState = CreateInitial(save.randomSeed, maps, save.character);
                save.worldState.worldTime = save.worldTime;
            }
            else if (save.worldState.economySchemaVersion < 1)
                UpgradeGlobalEconomy(save.worldState, maps, save.character, save.worldTime);
            else
                EnsureCityLocations(save.worldState, maps);
        }

        private static void UpgradeGlobalEconomy(SinglePlayerWorldState world, CityBlockoutFile maps,
            SinglePlayerCharacterData player, string worldTime)
        {
            var previousCities = world.cities;
            var previousMarkets = world.markets;
            var previousNpcs = world.npcs;
            var previousEvents = world.events;
            var previousLedger = world.ledger;
            var fresh = CreateInitial(world.randomState, maps, player);
            foreach (var city in fresh.cities)
            {
                var previous = FindCityInArray(previousCities, city.cityId);
                if (previous == null) continue;
                city.localPriceIndexBps = previous.localPriceIndexBps;
                city.wageIndexBps = previous.wageIndexBps;
                city.unemploymentBps = previous.unemploymentBps;
                city.gdpGcuMinor = previous.gdpGcuMinor;
                city.treasuryGcuMinor = previous.treasuryGcuMinor;
                city.dailyConsumptionGcuMinor = previous.dailyConsumptionGcuMinor;
                city.dailyPayrollGcuMinor = previous.dailyPayrollGcuMinor;
                city.dailyTaxGcuMinor = previous.dailyTaxGcuMinor;
            }
            world.economySchemaVersion = 1;
            world.randomState = fresh.randomState;
            world.worldTime = string.IsNullOrWhiteSpace(worldTime) ? fresh.worldTime : worldTime;
            world.countries = fresh.countries;
            world.currencies = fresh.currencies;
            world.tradeFlows = fresh.tradeFlows;
            world.tradeAccounts = fresh.tradeAccounts;
            world.monetaryAuthorities = fresh.monetaryAuthorities;
            world.fiscalAccounts = fresh.fiscalAccounts;
            world.politics = fresh.politics;
            world.cities = fresh.cities;
            world.markets = previousMarkets != null && previousMarkets.Length >= 5 ? previousMarkets : fresh.markets;
            world.npcs = previousNpcs != null && previousNpcs.Length > 0 ? previousNpcs : fresh.npcs;
            world.events = previousEvents ?? fresh.events;
            world.ledger = previousLedger ?? fresh.ledger;
            EnsureCityLocations(world, maps);
        }

        private static SinglePlayerCityEconomyState FindCityInArray(SinglePlayerCityEconomyState[] cities, string cityId)
        {
            if (cities == null) return null;
            foreach (var city in cities) if (city != null && city.cityId == cityId) return city;
            return null;
        }

        public static int CatchUpOffline(SinglePlayerSaveData save, DateTime nowUtc, int maximumHours)
        {
            if (save == null || save.worldState == null) throw new ArgumentNullException(nameof(save));
            if (maximumHours < 0 || maximumHours > 168) throw new ArgumentOutOfRangeException(nameof(maximumHours));
            if (!DateTime.TryParse(save.lastPlayedUtc, System.Globalization.CultureInfo.InvariantCulture,
                System.Globalization.DateTimeStyles.RoundtripKind, out var lastPlayed))
            {
                save.lastPlayedUtc = nowUtc.ToUniversalTime().ToString("O", System.Globalization.CultureInfo.InvariantCulture);
                return 0;
            }
            var elapsed = nowUtc.ToUniversalTime() - lastPlayed.ToUniversalTime();
            if (elapsed <= TimeSpan.Zero) return 0;
            var simulatedHours = Math.Min(maximumHours, (int)Math.Floor(elapsed.TotalHours * 12d));
            if (simulatedHours <= 0) return 0;
            for (var i = 0; i < simulatedHours; i++) AdvanceHour(save.worldState);
            save.worldTime = save.worldState.worldTime;
            save.worldTick += simulatedHours * 60L;
            save.lastPlayedUtc = nowUtc.ToUniversalTime().ToString("O", System.Globalization.CultureInfo.InvariantCulture);
            return simulatedHours;
        }

        public static void AdvanceHour(SinglePlayerWorldState world)
        {
            if (world == null || world.schemaVersion != 1 || world.markets == null || world.cities == null || world.npcs == null)
                throw new InvalidOperationException("The local world simulation state is incomplete.");
            world.simulationTick++;
            world.hourOfDay = (world.hourOfDay + 1) % 24;
            var newDay = world.hourOfDay == 0;
            if (newDay) world.dayIndex++;
            if (DateTime.TryParse(world.worldTime, System.Globalization.CultureInfo.InvariantCulture,
                System.Globalization.DateTimeStyles.RoundtripKind, out var gameTime))
                world.worldTime = gameTime.AddHours(1).ToString("O", System.Globalization.CultureInfo.InvariantCulture);
            ExpireEvents(world);
            UpdateMarkets(world);
            UpdateTradeAccounts(world);
            UpdateGlobalEconomy(world, 1f / 24f);
            for (var i = 0; i < world.npcs.Length; i++)
            {
                var npc = world.npcs[i];
                var city = FindCity(world, npc.cityId);
                if (city != null) AdvanceNpc(world, npc, city);
            }
            UpdateRelationships(world);
            UpdateCityIndices(world);
            if (newDay)
            {
                SettleCityDay(world);
                MaybeCreateWorldEvent(world);
            }
            world.lastSimulationUtc = DateTime.UtcNow.ToString("O", System.Globalization.CultureInfo.InvariantCulture);
        }

        private static SinglePlayerMarketState Market(string id, string name, long price, float supply, float demand, float inventory, int volatility)
        {
            return new SinglePlayerMarketState
            {
                marketId = id, displayName = name, basePriceGcuMinor = price, currentPriceGcuMinor = price,
                supplyUnits = supply, demandUnits = demand, inventoryUnits = inventory,
                targetInventoryUnits = inventory, volatilityBps = volatility
            };
        }

        private static void UpdateTradeAccounts(SinglePlayerWorldState world)
        {
            foreach (var account in world.tradeAccounts)
            {
                account.lastExportsGcuMinor = 0;
                account.lastImportsGcuMinor = 0;
                account.lastTariffRevenueGcuMinor = 0;
                account.lastFreightCostGcuMinor = 0;
            }
            var freight = FindMarket(world, "market_freight");
            foreach (var flow in world.tradeFlows)
            {
                if (flow == null) continue;
                var market = FindMarket(world, flow.commodityMarketId);
                var exporter = FindTradeAccount(world, flow.exporterCountryId);
                var importer = FindTradeAccount(world, flow.importerCountryId);
                if (market == null || exporter == null || importer == null) continue;
                var hourlyUnits = flow.quantityUnits / 24f;
                var value = Math.Max(0L, (long)Math.Round(hourlyUnits * market.currentPriceGcuMinor));
                var tariff = value * flow.tariffBps / 10000L;
                var freightCost = freight == null ? 0L :
                    Math.Max(0L, (long)Math.Round(hourlyUnits * freight.currentPriceGcuMinor * flow.freightIndexBps / 10000d));
                exporter.lastExportsGcuMinor += value;
                exporter.cumulativeExportsGcuMinor += value;
                importer.lastImportsGcuMinor += value;
                importer.cumulativeImportsGcuMinor += value;
                importer.lastTariffRevenueGcuMinor += tariff;
                importer.lastFreightCostGcuMinor += freightCost;
            }
        }

        private static void UpdateGlobalEconomy(SinglePlayerWorldState world, float fraction)
        {
            var energyShock = PriceRatio(world, "market_energy") - 1f;
            foreach (var country in world.countries)
            {
                if (country == null) continue;
                var trade = FindTradeAccount(world, country.countryId);
                var authority = FindMonetaryAuthority(world, country.countryId);
                var fiscal = FindFiscalAccount(world, country.countryId);
                var currency = FindCurrency(world, country.currencyId);
                var politics = FindPolitics(world, country.countryId);
                var gdp = Math.Max(1L, country.gdpGcuMinor);
                var netTrade = trade == null ? 0L : trade.lastExportsGcuMinor - trade.lastImportsGcuMinor;
                country.tradeBalanceGcuMinor = ClampLong(
                    (long)(country.tradeBalanceGcuMinor * 0.9995d + netTrade * 0.02d),
                    -(long)(gdp * 0.30d), (long)(gdp * 0.30d));

                var growthPct = country.growthBps / 100f;
                var inflationPct = country.inflationBps / 100f;
                var unemploymentPct = country.unemploymentBps / 100f;
                var energyImportShare = country.energyImportShareBps / 10000f;
                var tradeRatio = country.tradeBalanceGcuMinor / (double)gdp;
                inflationPct = Mathf.Clamp(inflationPct + energyShock * energyImportShare * 0.035f * fraction, -2f, 35f);
                growthPct = Mathf.Clamp(growthPct + (float)tradeRatio * 0.025f * fraction, -8f, 12f);
                unemploymentPct = Mathf.Clamp(unemploymentPct - growthPct * 0.001f * fraction, 1f, 35f);
                country.inflationBps = PercentToBps(inflationPct);
                country.growthBps = PercentToBps(growthPct);
                country.unemploymentBps = PercentToBps(unemploymentPct);
                country.gdpGcuMinor = Math.Max(1L, country.gdpGcuMinor +
                    (long)Math.Round(country.gdpGcuMinor * growthPct / 100d / 8760d));

                if (authority != null)
                {
                    var policyRatePct = authority.policyRateBps / 100f;
                    var targetPct = authority.inflationTargetBps / 100f;
                    var policyDeltaPct = Mathf.Clamp((inflationPct - targetPct) * 0.012f -
                        (growthPct - 2.5f) * 0.003f, -0.08f, 0.08f) * fraction;
                    authority.policyRateBps = Mathf.Clamp(authority.policyRateBps + PercentToBps(policyDeltaPct), 0, 2500);
                    authority.foreignReservesGcuMinor = Math.Max(0L,
                        authority.foreignReservesGcuMinor + (long)Math.Round(netTrade * 0.001d));
                    country.policyRateBps = authority.policyRateBps;
                    country.foreignReservesGcuMinor = authority.foreignReservesGcuMinor;
                    policyRatePct = authority.policyRateBps / 100f;
                    if (currency != null)
                    {
                        var fxDelta = ((policyRatePct - 3f) * 0.00012f -
                            (inflationPct - 2f) * 0.00009f + (float)tradeRatio * 0.0008f -
                            country.riskBps / 100f * 0.000006f) * fraction;
                        currency.fxRateToGcuMicros = (long)Math.Round(currency.fxRateToGcuMicros * (1d + fxDelta));
                        currency.fxRateToGcuMicros = Math.Max((long)(currency.baseFxRateToGcuMicros * 0.25d),
                            Math.Min((long)(currency.baseFxRateToGcuMicros * 2.5d), currency.fxRateToGcuMicros));
                    }
                }

                if (fiscal != null)
                {
                    var annualRevenue = fiscal.annualRevenueGcuMinor * Mathf.Clamp(1f + growthPct * 0.004f, 0.75f, 1.3f);
                    var annualSpending = fiscal.annualSpendingGcuMinor * Mathf.Clamp(1f + inflationPct * 0.002f, 0.75f, 1.4f);
                    var revenue = (long)Math.Round(annualRevenue / 8760d * 1f + (trade != null ? trade.lastTariffRevenueGcuMinor : 0L));
                    var spending = (long)Math.Round(annualSpending / 8760d);
                    var balance = revenue - spending;
                    fiscal.treasuryCashGcuMinor = Math.Max(0L, fiscal.treasuryCashGcuMinor + balance);
                    fiscal.debtGcuMinor = Math.Max(0L, fiscal.debtGcuMinor + (balance < 0 ? -balance : -(long)(balance * 0.25d)));
                    country.debtToGdpBps = Mathf.Clamp(Mathf.RoundToInt(fiscal.debtGcuMinor / (float)gdp * 10000f), 0, 50000);
                }

                if (politics != null)
                {
                    var performance = Mathf.Clamp(56f + growthPct * 2f -
                        Mathf.Max(0f, inflationPct - 2f) * 2.2f -
                        (unemploymentPct - 5f) * 1.4f, 0f, 100f);
                    politics.confidenceBps = Mathf.Clamp(Mathf.RoundToInt(
                        politics.confidenceBps * 0.996f + performance * 100f * 0.004f), 0, 10000);
                    if (politics.electionStatus == "scheduled" &&
                        DateTime.TryParse(politics.nextElectionAt, System.Globalization.CultureInfo.InvariantCulture,
                            System.Globalization.DateTimeStyles.RoundtripKind, out var electionAt) &&
                        DateTime.TryParse(world.worldTime, System.Globalization.CultureInfo.InvariantCulture,
                            System.Globalization.DateTimeStyles.RoundtripKind, out var currentWorldTime) &&
                        currentWorldTime >= electionAt)
                    {
                        politics.electionStatus = "due";
                        AddLedger(world, "election_due", null, null, country.countryId + " 选举周期到期", 0);
                    }
                }
            }
        }

        private static SinglePlayerTradeAccountState FindTradeAccount(SinglePlayerWorldState world, string countryId)
        {
            foreach (var item in world.tradeAccounts) if (item != null && item.countryId == countryId) return item;
            return null;
        }

        private static SinglePlayerMonetaryAuthorityState FindMonetaryAuthority(SinglePlayerWorldState world, string countryId)
        {
            foreach (var item in world.monetaryAuthorities) if (item != null && item.countryId == countryId) return item;
            return null;
        }

        private static SinglePlayerFiscalAccountState FindFiscalAccount(SinglePlayerWorldState world, string countryId)
        {
            foreach (var item in world.fiscalAccounts) if (item != null && item.countryId == countryId) return item;
            return null;
        }

        private static SinglePlayerPoliticalState FindPolitics(SinglePlayerWorldState world, string countryId)
        {
            foreach (var item in world.politics) if (item != null && item.countryId == countryId) return item;
            return null;
        }

        private static SinglePlayerCurrencyState FindCurrency(SinglePlayerWorldState world, string currencyId)
        {
            foreach (var item in world.currencies) if (item != null && item.currencyId == currencyId) return item;
            return null;
        }

        private static long ClampLong(long value, long minimum, long maximum)
        {
            return Math.Max(minimum, Math.Min(maximum, value));
        }

        private static void UpdateMarkets(SinglePlayerWorldState world)
        {
            foreach (var market in world.markets)
            {
                if (market == null || market.basePriceGcuMinor <= 0) continue;
                var supplyFactor = 1f;
                var demandFactor = 1f;
                foreach (var worldEvent in world.events)
                {
                    if (worldEvent == null || worldEvent.status != "active" || world.simulationTick >= worldEvent.expiresAtTick) continue;
                    if (!string.IsNullOrWhiteSpace(worldEvent.marketId) && worldEvent.marketId != market.marketId) continue;
                    if (worldEvent.eventType == "market_supply_disruption" ||
                        worldEvent.eventType == "transport_delay" && market.marketId == "market_freight" ||
                        worldEvent.eventType == "weather_alert" && market.marketId == "market_food")
                        supplyFactor *= Mathf.Clamp(1f - worldEvent.magnitudeBps / 10000f, 0.5f, 1.5f);
                    if (worldEvent.eventType == "city_festival" && market.marketId == "market_food")
                        demandFactor *= 1f + worldEvent.magnitudeBps / 10000f;
                }
                var supply = Mathf.Max(1f, market.supplyUnits * supplyFactor);
                var demand = Mathf.Max(1f, market.demandUnits * demandFactor);
                var demandPressure = (demand - supply) / supply;
                var inventoryPressure = (market.targetInventoryUnits - market.inventoryUnits) / Mathf.Max(1f, market.targetInventoryUnits);
                var change = Mathf.Clamp(demandPressure * 0.0035f + inventoryPressure * 0.0012f,
                    -market.volatilityBps / 10000f, market.volatilityBps / 10000f);
                market.currentPriceGcuMinor = Math.Max(1L, (long)Math.Round(market.currentPriceGcuMinor * (1d + change)));
                market.lastPriceChangeBps = Mathf.RoundToInt(change * 10000f);
                market.inventoryUnits = Mathf.Max(0f, market.inventoryUnits + (supply - demand) / 24f);
            }
        }

        private static void AdvanceNpc(SinglePlayerWorldState world, SinglePlayerNpcState npc, SinglePlayerCityEconomyState city)
        {
            var hour = world.hourOfDay;
            var isLateShift = npc.scheduleProfile == "late_shift";
            var workStart = isLateShift ? 14 : 8;
            var workEnd = isLateShift ? 22 : 17;
            string action;
            if (hour == workStart - 1) action = "commute_work";
            else if (hour == workEnd) action = "commute_home";
            else if (hour >= workStart && hour < workEnd) action = npc.occupationId == "student" ? "study" : npc.occupationId == "unemployed" ? "job_search" : "work";
            else if (hour == 7 || hour == 12 || hour == 18) action = "meal";
            else if (hour >= 19 && hour < 22) action = "social";
            else if (hour >= 22 || hour < 6) action = "sleep";
            else action = "home";

            var isAtWork = action == "work" || action == "study" || action == "job_search" || action == "commute_work";
            var isOut = isAtWork || action == "meal" || action == "social";
            var targetX = isOut ? npc.workX : npc.homeX;
            var targetZ = isOut ? npc.workZ : npc.homeZ;
            var dx = targetX - npc.x;
            var dz = targetZ - npc.z;
            var distance = Mathf.Sqrt(dx * dx + dz * dz);
            var step = 500f;
            if (distance > 0.01f)
            {
                var ratio = Mathf.Min(1f, step / distance);
                npc.x += dx * ratio;
                npc.z += dz * ratio;
                npc.heading = Mathf.Atan2(dx, dz) * Mathf.Rad2Deg;
            }
            npc.currentAction = action;
            npc.hungerBps = Mathf.Clamp(npc.hungerBps + 260, 0, 10000);
            npc.socialBps = Mathf.Clamp(npc.socialBps - (action == "social" ? 20 : 130), 0, 10000);
            npc.energyBps = action == "sleep"
                ? Mathf.Clamp(npc.energyBps + 1150, 0, 10000)
                : Mathf.Clamp(npc.energyBps - (action == "work" ? 300 : 180), 0, 10000);

            if (action == "meal") ConsumeMeal(world, npc, city);
            var payHour = isLateShift ? 22 : 18;
            if (hour == payHour && npc.dailyWageMinor > 0 && npc.lastPaidDay < world.dayIndex)
            {
                npc.walletBalanceMinor += npc.dailyWageMinor;
                npc.lastPaidDay = world.dayIndex;
                var populationWeight = Math.Max(1L, city.population / NpcsPerCity);
                var payrollGcuMinor = ToGcuMinor(npc.dailyWageMinor, city.localPriceIndexBps) * populationWeight;
                city.dailyPayrollGcuMinor += payrollGcuMinor;
                AddLedger(world, "npc_payroll", city.cityId, npc.npcId, "NPC 日薪结算", payrollGcuMinor);
            }
        }

        private static void ConsumeMeal(SinglePlayerWorldState world, SinglePlayerNpcState npc, SinglePlayerCityEconomyState city)
        {
            var food = FindMarket(world, "market_food");
            var foodPriceRatio = food == null ? 1f : food.currentPriceGcuMinor / (float)Math.Max(1L, food.basePriceGcuMinor);
            var localPriceRatio = city.localPriceIndexBps / 10000f;
            var mealCost = Math.Max(100L, (long)Math.Round(750L * localPriceRatio * foodPriceRatio));
            if (npc.walletBalanceMinor >= mealCost)
            {
                npc.walletBalanceMinor -= mealCost;
                npc.hungerBps = Mathf.Clamp(npc.hungerBps - 3100, 0, 10000);
                var populationWeight = Math.Max(1L, city.population / NpcsPerCity);
                var consumptionGcuMinor = ToGcuMinor(mealCost, city.localPriceIndexBps) * populationWeight;
                city.dailyConsumptionGcuMinor += consumptionGcuMinor;
                if (food != null) food.demandUnits += 220f * city.population / 20000000f;
                AddLedger(world, "npc_consumption", city.cityId, npc.npcId, "NPC 餐饮消费", consumptionGcuMinor);
            }
            else
            {
                npc.hungerBps = Mathf.Clamp(npc.hungerBps + 650, 0, 10000);
            }
        }

        private static void UpdateRelationships(SinglePlayerWorldState world)
        {
            foreach (var npc in world.npcs)
            {
                if (npc == null || npc.relationships == null || npc.currentAction != "social") continue;
                foreach (var relationship in npc.relationships)
                {
                    if (relationship == null) continue;
                    var other = FindNpc(world, relationship.otherNpcId);
                    if (other == null || other.cityId != npc.cityId || other.currentAction != "social") continue;
                    var distance = Vector2.Distance(new Vector2(npc.x, npc.z), new Vector2(other.x, other.z));
                    if (distance < 120f) relationship.affinityBps = Mathf.Clamp(relationship.affinityBps + 15, 0, 10000);
                }
            }
        }

        private static void UpdateCityIndices(SinglePlayerWorldState world)
        {
            foreach (var city in world.cities)
            {
                if (city == null) continue;
                var food = PriceRatio(world, "market_food");
                var energy = PriceRatio(world, "market_energy");
                var freight = PriceRatio(world, "market_freight");
                var raw = PriceRatio(world, "market_raw_materials");
                var electronics = PriceRatio(world, "market_electronics");
                var basket = food * 0.35f + energy * 0.20f + freight * 0.15f + raw * 0.15f + electronics * 0.15f;
                var currency = FindCurrency(world, city.currencyId);
                var fxRatio = currency == null ? 1f : currency.fxRateToGcuMicros / (float)Math.Max(1L, currency.baseFxRateToGcuMicros);
                var importPressure = (fxRatio - 1f) * city.importShareBps / 10000f * 0.002f;
                var energyPressure = (energy - 1f) * city.energyIntensityBps / 10000f * 0.001f;
                city.localPriceIndexBps = Mathf.Clamp(Mathf.RoundToInt(city.localPriceIndexBps *
                    (0.992f + basket * 0.008f + importPressure + energyPressure)), 5000, 30000);
            }
        }

        private static void SettleCityDay(SinglePlayerWorldState world)
        {
            foreach (var city in world.cities)
            {
                if (city == null) continue;
                city.dailyTaxGcuMinor = city.dailyConsumptionGcuMinor / 20L + city.dailyPayrollGcuMinor / 12L;
                city.treasuryGcuMinor = Math.Max(0L, city.treasuryGcuMinor + city.dailyTaxGcuMinor);
                city.gdpGcuMinor = Math.Max(0L, city.gdpGcuMinor + city.dailyConsumptionGcuMinor + city.dailyPayrollGcuMinor);
                var employed = 0;
                var sampled = 0;
                foreach (var npc in world.npcs)
                {
                    if (npc.cityId != city.cityId) continue;
                    sampled++;
                    if (npc.dailyWageMinor > 0) employed++;
                }
                city.unemploymentBps = sampled == 0 ? city.unemploymentBps : Mathf.Clamp(Mathf.RoundToInt((1f - employed / (float)sampled) * 10000f), 0, 10000);
                AddLedger(world, "city_tax", city.cityId, null, "城市每日税收入账", city.dailyTaxGcuMinor);
                city.dailyConsumptionGcuMinor = 0;
                city.dailyPayrollGcuMinor = 0;
            }
        }

        private static void MaybeCreateWorldEvent(SinglePlayerWorldState world)
        {
            if (NextRandom(ref world.randomState, 100) >= 32) return;
            var city = world.cities[NextRandom(ref world.randomState, world.cities.Length)];
            var kind = NextRandom(ref world.randomState, 4);
            var market = world.markets[NextRandom(ref world.randomState, world.markets.Length)];
            var magnitude = 450 + NextRandom(ref world.randomState, 1000);
            var duration = 12 + NextRandom(ref world.randomState, 37);
            var sequence = world.events.Length + world.simulationTick;
            var type = kind == 0 ? "market_supply_disruption" : kind == 1 ? "city_festival" : kind == 2 ? "transport_delay" : "weather_alert";
            var title = kind == 0 ? "供应链短期波动" : kind == 1 ? city.cityName + " 城市节庆" : kind == 2 ? "物流运输延迟" : "局部天气预警";
            var description = kind == 0 ? market.displayName + "供应暂时收紧，市场价格可能上行。" :
                kind == 1 ? "城市活动带动餐饮和零售需求增长。" :
                kind == 2 ? "部分运输路线延迟，物流成本可能上升。" : "天气变化影响部分城市供应和出行。";
            var worldEvent = new SinglePlayerWorldEventState
            {
                eventId = "sp_event_" + world.dayIndex + "_" + sequence,
                eventType = type,
                title = title,
                description = description,
                cityId = city.cityId,
                marketId = kind == 1 || kind == 3 ? "market_food" : kind == 2 ? "market_freight" : market.marketId,
                magnitudeBps = magnitude,
                createdAtTick = world.simulationTick,
                expiresAtTick = world.simulationTick + duration,
                status = "active"
            };
            var list = new List<SinglePlayerWorldEventState>(world.events ?? Array.Empty<SinglePlayerWorldEventState>());
            list.Add(worldEvent);
            if (list.Count > MaxEvents) list.RemoveRange(0, list.Count - MaxEvents);
            world.events = list.ToArray();
            AddLedger(world, "world_event", city.cityId, null, title, 0);
        }

        private static void ExpireEvents(SinglePlayerWorldState world)
        {
            foreach (var worldEvent in world.events)
                if (worldEvent != null && worldEvent.status == "active" && world.simulationTick >= worldEvent.expiresAtTick)
                    worldEvent.status = "expired";
        }

        private static void AddLedger(SinglePlayerWorldState world, string type, string cityId, string npcId, string description, long amount)
        {
            var list = new List<SinglePlayerEconomyLedgerEntry>(world.ledger ?? Array.Empty<SinglePlayerEconomyLedgerEntry>());
            list.Add(new SinglePlayerEconomyLedgerEntry
            {
                entryId = "sp_ledger_" + (++world.ledgerSequence),
                entryType = type,
                cityId = cityId,
                npcId = npcId,
                description = description,
                amountGcuMinor = Math.Max(0L, amount),
                worldTick = world.simulationTick
            });
            if (list.Count > MaxLedgerEntries) list.RemoveRange(0, list.Count - MaxLedgerEntries);
            world.ledger = list.ToArray();
        }

        private static long ToGcuMinor(long localMinor, int localPriceIndexBps)
        {
            return Math.Max(0L, localMinor * 10000L / Math.Max(1, localPriceIndexBps));
        }

        private static float PriceRatio(SinglePlayerWorldState world, string marketId)
        {
            var market = FindMarket(world, marketId);
            return market == null ? 1f : market.currentPriceGcuMinor / (float)Math.Max(1L, market.basePriceGcuMinor);
        }

        private static SinglePlayerCityEconomyState FindCity(SinglePlayerWorldState world, string cityId)
        {
            foreach (var city in world.cities) if (city != null && city.cityId == cityId) return city;
            return null;
        }

        private static SinglePlayerMarketState FindMarket(SinglePlayerWorldState world, string marketId)
        {
            foreach (var market in world.markets) if (market != null && market.marketId == marketId) return market;
            return null;
        }

        private static SinglePlayerNpcState FindNpc(SinglePlayerWorldState world, string npcId)
        {
            foreach (var npc in world.npcs) if (npc != null && npc.npcId == npcId) return npc;
            return null;
        }

        private static CityBlockout FindBlockout(CityBlockoutFile maps, string cityId)
        {
            if (maps == null || maps.blockouts == null) return null;
            foreach (var blockout in maps.blockouts) if (blockout != null && blockout.cityId == cityId) return blockout;
            return null;
        }

        private static Vector2 FindPoi(CityBlockout city, string poiType, Vector2 fallback)
        {
            if (city == null || city.pois == null) return fallback;
            foreach (var poi in city.pois)
                if (poi != null && poi.poiType == poiType && poi.position != null && poi.position.Length >= 2)
                    return new Vector2(poi.position[0], poi.position[1]);
            return fallback;
        }

        private static void EnsureCityLocations(SinglePlayerWorldState world, CityBlockoutFile maps)
        {
            foreach (var npc in world.npcs)
            {
                if (npc == null) continue;
                var city = FindBlockout(maps, npc.cityId);
                if (city == null || city.boundsMeters == null) continue;
                npc.homeX = Mathf.Clamp(npc.homeX, 20f, city.boundsMeters.width - 20f);
                npc.homeZ = Mathf.Clamp(npc.homeZ, 20f, city.boundsMeters.height - 20f);
                npc.workX = Mathf.Clamp(npc.workX, 20f, city.boundsMeters.width - 20f);
                npc.workZ = Mathf.Clamp(npc.workZ, 20f, city.boundsMeters.height - 20f);
                npc.x = Mathf.Clamp(npc.x, 0f, city.boundsMeters.width);
                npc.z = Mathf.Clamp(npc.z, 0f, city.boundsMeters.height);
            }
        }

        public static void Validate(SinglePlayerWorldState world)
        {
            if (world == null || world.schemaVersion != 1 || world.economySchemaVersion < 0 || world.economySchemaVersion > 1 ||
                world.randomState < 0 || world.simulationTick < 0 || world.ledgerSequence < 0 || world.dayIndex < 0 ||
                world.hourOfDay < 0 || world.hourOfDay > 23 ||
                !DateTime.TryParse(world.worldTime, System.Globalization.CultureInfo.InvariantCulture,
                    System.Globalization.DateTimeStyles.RoundtripKind, out _) ||
                world.markets == null || world.markets.Length < 5 ||
                world.cities == null || world.cities.Length < 5 ||
                world.npcs == null || world.npcs.Length > 500 ||
                world.events == null || world.events.Length > MaxEvents ||
                world.ledger == null || world.ledger.Length > MaxLedgerEntries)
                throw new InvalidOperationException("The local world simulation snapshot violates its schema.");
            if (world.economySchemaVersion == 1 &&
                (world.countries == null || world.countries.Length != 24 ||
                 world.currencies == null || world.currencies.Length != 24 ||
                 world.tradeFlows == null || world.tradeFlows.Length < 1 ||
                 world.tradeAccounts == null || world.tradeAccounts.Length != 24 ||
                 world.monetaryAuthorities == null || world.monetaryAuthorities.Length != 24 ||
                 world.fiscalAccounts == null || world.fiscalAccounts.Length != 24 ||
                 world.politics == null || world.politics.Length != 24))
                throw new InvalidOperationException("The 24-country economy snapshot is incomplete.");
            var marketIds = new HashSet<string>();
            foreach (var market in world.markets)
            {
                if (market == null || string.IsNullOrWhiteSpace(market.marketId) || !marketIds.Add(market.marketId) ||
                    market.basePriceGcuMinor <= 0 || market.currentPriceGcuMinor <= 0 ||
                    !IsFinite(market.supplyUnits) || !IsFinite(market.demandUnits) || !IsFinite(market.inventoryUnits) ||
                    market.supplyUnits <= 0f || market.demandUnits <= 0f || market.inventoryUnits < 0f ||
                    market.volatilityBps < 1 || market.volatilityBps > 1000)
                    throw new InvalidOperationException("A local market record is invalid.");
            }
            var cityIds = new HashSet<string>();
            foreach (var city in world.cities)
            {
                if (city == null || string.IsNullOrWhiteSpace(city.cityId) || !cityIds.Add(city.cityId) ||
                    string.IsNullOrWhiteSpace(city.countryId) || string.IsNullOrWhiteSpace(city.currencyId) ||
                    city.population <= 0 || city.energyIntensityBps < 0 || city.energyIntensityBps > 10000 ||
                    city.importShareBps < 0 || city.importShareBps > 10000 ||
                    city.localPriceIndexBps < 5000 || city.localPriceIndexBps > 30000 ||
                    city.wageIndexBps < 1000 || city.wageIndexBps > 50000 ||
                    city.unemploymentBps < 0 || city.unemploymentBps > 10000 ||
                    city.gdpGcuMinor < 0 || city.treasuryGcuMinor < 0)
                    throw new InvalidOperationException("A local city economy record is invalid.");
            }
            if (world.economySchemaVersion == 1)
            {
                var countryIds = new HashSet<string>();
                foreach (var country in world.countries)
                    if (country == null || string.IsNullOrWhiteSpace(country.countryId) || !countryIds.Add(country.countryId) ||
                        string.IsNullOrWhiteSpace(country.currencyId) || country.population <= 0 || country.gdpGcuMinor <= 0 ||
                        country.growthBps < -1000 || country.growthBps > 2000 ||
                        country.inflationBps < -500 || country.inflationBps > 5000 ||
                        country.unemploymentBps < 0 || country.unemploymentBps > 10000 ||
                        country.policyRateBps < 0 || country.policyRateBps > 5000 ||
                        country.debtToGdpBps < 0 || country.debtToGdpBps > 100000 ||
                        country.foreignReservesGcuMinor < 0 || country.riskBps < 0 || country.riskBps > 10000 ||
                        country.energyImportShareBps < 0 || country.energyImportShareBps > 10000 ||
                        country.importShareBps < 0 || country.importShareBps > 10000)
                        throw new InvalidOperationException("A country macroeconomic record is invalid.");
                var currencyIds = new HashSet<string>();
                foreach (var currency in world.currencies)
                    if (currency == null || string.IsNullOrWhiteSpace(currency.currencyId) || !currencyIds.Add(currency.currencyId) ||
                        !countryIds.Contains(currency.countryId) || currency.fxRateToGcuMicros <= 0 || currency.baseFxRateToGcuMicros <= 0)
                        throw new InvalidOperationException("A currency FX record is invalid.");
                var flowIds = new HashSet<string>();
                foreach (var flow in world.tradeFlows)
                    if (flow == null || string.IsNullOrWhiteSpace(flow.flowId) || !flowIds.Add(flow.flowId) ||
                        !countryIds.Contains(flow.exporterCountryId) || !countryIds.Contains(flow.importerCountryId) ||
                        !marketIds.Contains(flow.commodityMarketId) || flow.quantityUnits <= 0 ||
                        flow.tariffBps < 0 || flow.tariffBps > 10000 || flow.freightIndexBps <= 0)
                        throw new InvalidOperationException("A global trade flow is invalid.");
                foreach (var account in world.tradeAccounts)
                    if (account == null || !countryIds.Contains(account.countryId) ||
                        account.lastExportsGcuMinor < 0 || account.lastImportsGcuMinor < 0 ||
                        account.cumulativeExportsGcuMinor < 0 || account.cumulativeImportsGcuMinor < 0)
                        throw new InvalidOperationException("A trade account is invalid.");
                foreach (var authority in world.monetaryAuthorities)
                    if (authority == null || !countryIds.Contains(authority.countryId) ||
                        authority.policyRateBps < 0 || authority.policyRateBps > 5000 ||
                        authority.inflationTargetBps < 0 || authority.inflationTargetBps > 1000 ||
                        authority.foreignReservesGcuMinor < 0)
                        throw new InvalidOperationException("A monetary authority record is invalid.");
                foreach (var fiscal in world.fiscalAccounts)
                    if (fiscal == null || !countryIds.Contains(fiscal.countryId) ||
                        fiscal.annualRevenueGcuMinor < 0 || fiscal.annualSpendingGcuMinor < 0 ||
                        fiscal.debtGcuMinor < 0 || fiscal.treasuryCashGcuMinor < 0)
                        throw new InvalidOperationException("A fiscal account record is invalid.");
                foreach (var political in world.politics)
                    if (political == null || !countryIds.Contains(political.countryId) ||
                        political.confidenceBps < 0 || political.confidenceBps > 10000 ||
                        (political.electionStatus != "scheduled" && political.electionStatus != "due" && political.electionStatus != "unscheduled"))
                        throw new InvalidOperationException("A political state record is invalid.");
            }
            var npcIds = new HashSet<string>();
            foreach (var npc in world.npcs)
            {
                if (npc == null || string.IsNullOrWhiteSpace(npc.npcId) || !npcIds.Add(npc.npcId) ||
                    string.IsNullOrWhiteSpace(npc.displayName) || !cityIds.Contains(npc.cityId) ||
                    !IsFinite(npc.x) || !IsFinite(npc.z) || !IsFinite(npc.homeX) || !IsFinite(npc.homeZ) ||
                    !IsFinite(npc.workX) || !IsFinite(npc.workZ) || !IsFinite(npc.heading) ||
                    npc.walletBalanceMinor < 0 || npc.dailyWageMinor < 0 ||
                    npc.hungerBps < 0 || npc.hungerBps > 10000 || npc.energyBps < 0 || npc.energyBps > 10000 ||
                    npc.socialBps < 0 || npc.socialBps > 10000 || npc.relationships == null)
                    throw new InvalidOperationException("A local NPC record is invalid.");
            }
            foreach (var worldEvent in world.events)
                if (worldEvent == null || string.IsNullOrWhiteSpace(worldEvent.eventId) ||
                    worldEvent.createdAtTick < 0 || worldEvent.expiresAtTick <= worldEvent.createdAtTick ||
                    (worldEvent.status != "active" && worldEvent.status != "expired"))
                    throw new InvalidOperationException("A local world event is invalid.");
            foreach (var entry in world.ledger)
                if (entry == null || string.IsNullOrWhiteSpace(entry.entryId) ||
                    entry.worldTick < 0 || entry.amountGcuMinor < 0)
                    throw new InvalidOperationException("A local economy ledger entry is invalid.");
        }

        private static bool IsFinite(float value) => !float.IsNaN(value) && !float.IsInfinity(value);

        private static int NextRandom(ref long state, int exclusiveMax)
        {
            if (exclusiveMax <= 1) return 0;
            unchecked { state = (state * 1103515245L + 12345L) & 0x7fffffffL; }
            return (int)(state % exclusiveMax);
        }
    }
}