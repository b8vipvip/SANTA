using System;

namespace Santa.Client.World
{
    [Serializable]
    public sealed class AccountCredentialsRequest { public string email; public string password; }

    [Serializable]
    public sealed class AccountSnapshot { public string accountId; public string email; }

    [Serializable]
    public sealed class SessionSnapshot { public string token; public string expiresAt; public string sessionId; }

    [Serializable]
    public sealed class AccountSessionEnvelope { public AccountSnapshot account; public SessionSnapshot session; }

    [Serializable]
    public sealed class SessionEnvelope { public SessionSnapshot session; }

    [Serializable]
    public sealed class AccountEnvelope { public AccountSnapshot account; }

    [Serializable]
    public sealed class CharacterListResponse { public CharacterSnapshot[] items; }

    [Serializable]
    public sealed class BirthplaceCatalogResponse { public BirthplaceOption[] items; }

    [Serializable]
    public sealed class BirthplaceOption
    {
        public string cityId;
        public string cityName;
        public string countryId;
        public string countryName;
        public string regionId;
        public string regionName;
        public string continentId;
        public string continentName;
        public string currencyId;
        public string currencyName;
        public string currencyCode;
        public string[] languages;
        public string[] industries;
        public string cityArchetype;
        public float localCostIndex;
        public float wageIndex;
    }

    [Serializable]
    public sealed class CharacterAppearance
    {
        public string gender;
        public string skinTone;
        public string faceShape;
        public string eyeShape;
        public string eyeColor;
        public string hairStyle;
        public string hairColor;
        public string browShape;
        public string mouthShape;
        public string topStyle;
        public string topColor;
        public string bottomStyle;
        public string bottomColor;
        public string accessory;

        public static CharacterAppearance CreateDefault()
        {
            return new CharacterAppearance
            {
                gender = "male", skinTone = "medium", faceShape = "oval", eyeShape = "almond", eyeColor = "brown",
                hairStyle = "short", hairColor = "black", browShape = "natural", mouthShape = "neutral",
                topStyle = "shirt", topColor = "blue", bottomStyle = "trousers", bottomColor = "charcoal", accessory = "none"
            };
        }
    }

    [Serializable]
    public sealed class CharacterAppearanceUpdateRequest { public CharacterAppearance appearance; public int expectedVersion; }

    [Serializable]
    public sealed class CharacterCreateRequest
    {
        public string birthplaceCityId;
        public int age;
        public string backgroundId;
        public string displayName;
        public string characterId;
        public string mode;
        public string saveId;
        public CharacterAppearance appearance;
    }

    [Serializable]
    public sealed class CharacterEnvelope { public CharacterSnapshot character; public string mode; }

    [Serializable]
    public sealed class CharacterSnapshot
    {
        public string characterId;
        public string displayName;
        public string mode;
        public string saveId;
        public string worldId;
        public int ageAtCreation;
        public string birthplaceCityId;
        public string birthplaceCountryId;
        public string citizenshipCountryId;
        public string currentCityId;
        public string currentCountryId;
        public string educationLevel;
        public int appearanceVersion;
        public CharacterAppearance appearance;
    }

    [Serializable]
    public sealed class SinglePlayerCharacterData
    {
        public string characterId;
        public string displayName;
        public int ageAtCreation;
        public string birthplaceCityId;
        public string birthplaceCountryId;
        public string currentCityId;
        public string currentCountryId;
        public string currencyId;
        public long walletBalanceMinor;
        public int appearanceVersion;
        public CharacterAppearance appearance;
    }

    [Serializable]
    public sealed class SinglePlayerSaveData
    {
        public int schemaVersion;
        public string saveId;
        public string accountId;
        public string worldId;
        public string mode;
        public string selectedModernScenario;
        public string selectedStartState;
        public string contentVersion;
        public long randomSeed;
        public string createdAtUtc;
        public string updatedAtUtc;
        public string lastPlayedUtc;
        public string worldTime;
        public long worldTick;
        public int saveVersion;
        public long lastCheckpointWorldTick;
        public string reservationStatus;
        public string reservationIdempotencyKey;
        public SinglePlayerWorldState worldState;
        public bool hasPosition;
        public float positionX;
        public float positionZ;
        public float heading;
        public SinglePlayerCharacterData character;
    }

    [Serializable]
    public sealed class SinglePlayerWorldState
    {
        public int schemaVersion;
        public int economySchemaVersion;
        public long randomState;
        public long simulationTick;
        public string worldTime;
        public long ledgerSequence;
        public long dayIndex;
        public int hourOfDay;
        public string lastSimulationUtc;
        public SinglePlayerMarketState[] markets;
        public SinglePlayerCountryEconomyState[] countries;
        public SinglePlayerCurrencyState[] currencies;
        public SinglePlayerTradeFlowState[] tradeFlows;
        public SinglePlayerTradeAccountState[] tradeAccounts;
        public SinglePlayerMonetaryAuthorityState[] monetaryAuthorities;
        public SinglePlayerFiscalAccountState[] fiscalAccounts;
        public SinglePlayerPoliticalState[] politics;
        public SinglePlayerCityEconomyState[] cities;
        public SinglePlayerNpcState[] npcs;
        public SinglePlayerWorldEventState[] events;
        public SinglePlayerEconomyLedgerEntry[] ledger;
    }

    [Serializable]
    public sealed class SinglePlayerEconomySeed
    {
        public int schemaVersion;
        public string worldId;
        public string initialWorldTime;
        public SinglePlayerSeedCountry[] countries;
        public SinglePlayerSeedCity[] cities;
        public SinglePlayerSeedCurrency[] currencies;
        public SinglePlayerSeedMarket[] markets;
        public SinglePlayerSeedTradeFlow[] tradeFlows;
        public SinglePlayerSeedMonetaryAuthority[] monetaryAuthorities;
        public SinglePlayerSeedFiscalAccount[] fiscalAccounts;
        public SinglePlayerSeedPoliticalCoalition[] politicalCoalitions;
        public SinglePlayerSeedElection[] electionSchedules;
    }

    [Serializable]
    public sealed class SinglePlayerSeedCountry
    {
        public string id;
        public string name;
        public string currencyId;
        public long population;
        public float gdpGcuBillion;
        public SinglePlayerSeedMacro macro;
        public SinglePlayerSeedGovernment government;
    }

    [Serializable]
    public sealed class SinglePlayerSeedMacro
    {
        public float growthPct;
        public float inflationPct;
        public float unemploymentPct;
        public float policyRatePct;
        public float debtToGdpPct;
        public float tradeBalanceGcuBillion;
        public float foreignReservesGcuBillion;
        public float riskIndex;
        public float energyImportShare;
        public float importShare;
    }

    [Serializable]
    public sealed class SinglePlayerSeedGovernment { public float confidenceIndex; public string rulingCoalitionId; }

    [Serializable]
    public sealed class SinglePlayerSeedCity
    {
        public string id;
        public string name;
        public string countryId;
        public string currencyId;
        public long population;
        public bool playable;
        public float localCostIndex;
        public float wageIndex;
        public float energyIntensity;
        public float importShare;
    }

    [Serializable]
    public sealed class SinglePlayerSeedCurrency { public string id; public string countryId; public string name; public string code; public float fxToGcu; }

    [Serializable]
    public sealed class SinglePlayerSeedMarket
    {
        public string id;
        public string name;
        public float basePriceGcu;
        public float supplyUnits;
        public float demandUnits;
        public float inventoryUnits;
        public float targetInventoryUnits;
        public float volatility;
    }

    [Serializable]
    public sealed class SinglePlayerSeedTradeFlow
    {
        public string id;
        public string exporterCountryId;
        public string importerCountryId;
        public string commodityMarketId;
        public float quantityUnits;
        public string settlementCurrencyId;
        public int tariffBps;
        public float freightIndex;
    }

    [Serializable]
    public sealed class SinglePlayerSeedMonetaryAuthority
    {
        public string countryId;
        public float policyRatePct;
        public float inflationTargetPct;
        public float foreignReservesGcuBillion;
    }

    [Serializable]
    public sealed class SinglePlayerSeedFiscalAccount
    {
        public string countryId;
        public float annualRevenueGcuBillion;
        public float annualSpendingGcuBillion;
        public float debtGcuBillion;
        public float treasuryCashGcuBillion;
    }

    [Serializable]
    public sealed class SinglePlayerSeedPoliticalCoalition
    {
        public string id;
        public string countryId;
        public string coalitionType;
        public float confidenceIndex;
    }

    [Serializable]
    public sealed class SinglePlayerSeedElection { public string countryId; public string nextElectionAt; public string status; }

    [Serializable]
    public sealed class SinglePlayerCountryEconomyState
    {
        public string countryId;
        public string name;
        public string currencyId;
        public long population;
        public long gdpGcuMinor;
        public int growthBps;
        public int inflationBps;
        public int unemploymentBps;
        public int policyRateBps;
        public int debtToGdpBps;
        public long tradeBalanceGcuMinor;
        public long foreignReservesGcuMinor;
        public int riskBps;
        public int energyImportShareBps;
        public int importShareBps;
    }

    [Serializable]
    public sealed class SinglePlayerCurrencyState
    {
        public string currencyId;
        public string countryId;
        public long fxRateToGcuMicros;
        public long baseFxRateToGcuMicros;
    }

    [Serializable]
    public sealed class SinglePlayerTradeFlowState
    {
        public string flowId;
        public string exporterCountryId;
        public string importerCountryId;
        public string commodityMarketId;
        public float quantityUnits;
        public string settlementCurrencyId;
        public int tariffBps;
        public int freightIndexBps;
    }

    [Serializable]
    public sealed class SinglePlayerTradeAccountState
    {
        public string countryId;
        public long lastExportsGcuMinor;
        public long lastImportsGcuMinor;
        public long lastTariffRevenueGcuMinor;
        public long lastFreightCostGcuMinor;
        public long cumulativeExportsGcuMinor;
        public long cumulativeImportsGcuMinor;
    }

    [Serializable]
    public sealed class SinglePlayerMonetaryAuthorityState
    {
        public string countryId;
        public int policyRateBps;
        public int inflationTargetBps;
        public long foreignReservesGcuMinor;
    }

    [Serializable]
    public sealed class SinglePlayerFiscalAccountState
    {
        public string countryId;
        public long annualRevenueGcuMinor;
        public long annualSpendingGcuMinor;
        public long debtGcuMinor;
        public long treasuryCashGcuMinor;
    }

    [Serializable]
    public sealed class SinglePlayerPoliticalState
    {
        public string countryId;
        public int confidenceBps;
        public string nextElectionAt;
        public string electionStatus;
    }

    [Serializable]
    public sealed class SinglePlayerMarketState
    {
        public string marketId;
        public string displayName;
        public long basePriceGcuMinor;
        public long currentPriceGcuMinor;
        public float supplyUnits;
        public float demandUnits;
        public float inventoryUnits;
        public float targetInventoryUnits;
        public int volatilityBps;
        public int lastPriceChangeBps;
    }

    [Serializable]
    public sealed class SinglePlayerCityEconomyState
    {
        public string cityId;
        public string cityName;
        public string countryId;
        public string currencyId;
        public long population;
        public int energyIntensityBps;
        public int importShareBps;
        public int localPriceIndexBps;
        public int wageIndexBps;
        public int unemploymentBps;
        public long gdpGcuMinor;
        public long treasuryGcuMinor;
        public long dailyConsumptionGcuMinor;
        public long dailyPayrollGcuMinor;
        public long dailyTaxGcuMinor;
    }

    [Serializable]
    public sealed class SinglePlayerNpcState
    {
        public string npcId;
        public string displayName;
        public string cityId;
        public string occupationId;
        public string scheduleProfile;
        public string currentAction;
        public float homeX;
        public float homeZ;
        public float workX;
        public float workZ;
        public float x;
        public float z;
        public float heading;
        public long walletBalanceMinor;
        public long dailyWageMinor;
        public long lastPaidDay;
        public int hungerBps;
        public int energyBps;
        public int socialBps;
        public SinglePlayerNpcRelationship[] relationships;
    }

    [Serializable]
    public sealed class SinglePlayerNpcRelationship
    {
        public string otherNpcId;
        public int affinityBps;
    }

    [Serializable]
    public sealed class SinglePlayerWorldEventState
    {
        public string eventId;
        public string eventType;
        public string title;
        public string description;
        public string cityId;
        public string marketId;
        public int magnitudeBps;
        public long createdAtTick;
        public long expiresAtTick;
        public string status;
    }

    [Serializable]
    public sealed class SinglePlayerEconomyLedgerEntry
    {
        public string entryId;
        public string entryType;
        public string cityId;
        public string npcId;
        public string description;
        public long amountGcuMinor;
        public long worldTick;
    }

    [Serializable]
    public sealed class CharacterPresenceRequest
    {
        public string cityId;
        public float x;
        public float z;
        public float heading;
        public long sequence;
    }

    [Serializable]
    public sealed class CharacterPresenceSnapshot
    {
        public string characterId;
        public string displayName;
        public CharacterAppearance appearance;
        public int appearanceVersion;
        public string cityId;
        public float x;
        public float z;
        public float heading;
        public long sequence;
        public string lastSeenAt;
    }

    [Serializable]
    public sealed class CharacterPresenceListResponse { public CharacterPresenceSnapshot[] items; }

    [Serializable]
    public sealed class CityBlockoutFile { public int schemaVersion; public string worldId; public CityBlockout[] blockouts; }

    [Serializable]
    public sealed class CityBlockout
    {
        public string cityId;
        public string cityName;
        public string countryId;
        public string regionId;
        public string mapProfileId;
        public string coordinateSystem;
        public string units;
        public CityBounds boundsMeters;
        public string status;
        public CityRoadNode[] roadNodes;
        public CityRoad[] roads;
        public CityParcel[] parcels;
        public CityPoi[] pois;
    }

    [Serializable]
    public sealed class CityBounds { public int width; public int height; }

    [Serializable]
    public sealed class CityRoadNode { public string nodeId; public float[] position; public string junctionType; }

    [Serializable]
    public sealed class CityRoad
    {
        public string roadId;
        public string name;
        public string roadType;
        public string fromNodeId;
        public string toNodeId;
        public float[] start;
        public float[] end;
        public float lengthMeters;
        public float widthMeters;
        public int lanes;
        public int speedLimitKph;
    }

    [Serializable]
    public sealed class CityParcel
    {
        public string parcelId;
        public string districtId;
        public string landUse;
        public float[] center;
        public float[] footprintMeters;
        public string buildingType;
        public int floors;
    }

    [Serializable]
    public sealed class CityPoi { public string poiId; public string poiType; public string name; public float[] position; }
}
