using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Security.Cryptography;
using System.Text;
using UnityEngine;

namespace Santa.Client.World
{
    public sealed class SinglePlayerSaveStore : MonoBehaviour
    {
        [Serializable]
        private sealed class SaveEnvelope
        {
            public SinglePlayerSaveData data;
            public string checksum;
        }

        private const int CheckpointIntervalWorldTicks = 360;
        private const int MaxHistoryCheckpoints = 12;
        private string accountId;
        private string accountDirectory;

        public void Initialize(string ownerAccountId)
        {
            if (!IsSafeSegment(ownerAccountId)) throw new ArgumentException("A valid account id is required.", nameof(ownerAccountId));
            accountId = ownerAccountId;
            accountDirectory = Path.Combine(Application.persistentDataPath, "SANTA", "singleplayer", accountId);
            Directory.CreateDirectory(accountDirectory);
        }

        public SinglePlayerSaveData[] ListSaves()
        {
            EnsureInitialized();
            var items = new List<SinglePlayerSaveData>();
            var saveIds = new HashSet<string>(StringComparer.Ordinal);
            foreach (var path in Directory.GetFiles(accountDirectory, "*.json", SearchOption.TopDirectoryOnly))
                saveIds.Add(Path.GetFileNameWithoutExtension(path));
            foreach (var path in Directory.GetFiles(accountDirectory, "*.json.bak", SearchOption.TopDirectoryOnly))
            {
                var name = Path.GetFileName(path);
                if (name.EndsWith(".json.bak", StringComparison.OrdinalIgnoreCase))
                    saveIds.Add(name.Substring(0, name.Length - ".json.bak".Length));
            }
            foreach (var saveId in saveIds)
                if (TryLoad(saveId, out var data)) items.Add(data);
            return items.OrderByDescending(x => ParseUtc(x.updatedAtUtc)).ToArray();
        }

        public SinglePlayerSaveData CreateSave(string displayName, int age, BirthplaceOption birthplace, CharacterAppearance appearance)
        {
            EnsureInitialized();
            if (birthplace == null || string.IsNullOrWhiteSpace(birthplace.cityId) || string.IsNullOrWhiteSpace(birthplace.countryId))
                throw new ArgumentException("A valid birthplace is required.", nameof(birthplace));
            if (age < 18 || age > 75) throw new ArgumentOutOfRangeException(nameof(age), "Single-player characters must start between 18 and 75.");
            if (string.IsNullOrWhiteSpace(displayName)) throw new ArgumentException("A character name is required.", nameof(displayName));

            var now = DateTime.UtcNow.ToString("O", CultureInfo.InvariantCulture);
            var saveId = Guid.NewGuid().ToString("N");
            var randomSeed = DateTime.UtcNow.Ticks ^ ((long)Guid.NewGuid().GetHashCode() & 0x7fffffffL);
            var data = new SinglePlayerSaveData
            {
                schemaVersion = 4,
                saveId = saveId,
                accountId = accountId,
                worldId = "singleplayer_" + saveId,
                mode = "singleplayer",
                selectedModernScenario = "modern_baseline",
                selectedStartState = "present_day_baseline",
                contentVersion = Application.version,
                randomSeed = randomSeed,
                createdAtUtc = now,
                updatedAtUtc = now,
                lastPlayedUtc = now,
                worldTime = SinglePlayerWorldSimulation.GetInitialWorldTime(),
                worldTick = 0,
                saveVersion = 0,
                lastCheckpointWorldTick = 0,
                reservationStatus = "pending",
                reservationIdempotencyKey = Guid.NewGuid().ToString("N"),
                worldState = null,
                hasPosition = false,
                character = new SinglePlayerCharacterData
                {
                    characterId = "spchar_" + Guid.NewGuid().ToString("N"),
                    displayName = displayName.Trim(),
                    ageAtCreation = age,
                    birthplaceCityId = birthplace.cityId,
                    birthplaceCountryId = birthplace.countryId,
                    currentCityId = birthplace.cityId,
                    currentCountryId = birthplace.countryId,
                    currencyId = birthplace.currencyId,
                    walletBalanceMinor = 30000,
                    appearanceVersion = 1,
                    appearance = CloneAppearance(appearance)
                }
            };
            data.worldState = SinglePlayerWorldSimulation.CreateInitial(randomSeed, null, data.character);
            Save(data);
            return data;
        }

        public void Save(SinglePlayerSaveData data)
        {
            EnsureInitialized();
            Validate(data);
            var shouldCheckpoint = data.worldTick >= data.lastCheckpointWorldTick + CheckpointIntervalWorldTicks;
            if (shouldCheckpoint) data.lastCheckpointWorldTick = data.worldTick;
            data.updatedAtUtc = DateTime.UtcNow.ToString("O", CultureInfo.InvariantCulture);
            data.lastPlayedUtc = data.updatedAtUtc;
            data.saveVersion = Math.Max(0, data.saveVersion) + 1;
            var json = JsonUtility.ToJson(data);
            var envelope = new SaveEnvelope { data = data, checksum = Checksum(json) };
            var serialized = JsonUtility.ToJson(envelope);
            if (shouldCheckpoint) WriteHistoryCheckpoint(data.saveId, data.worldTick, data.saveVersion, serialized);
            WriteAtomic(PathFor(data.saveId), serialized);
        }

        public bool TryLoad(string saveId, out SinglePlayerSaveData data)
        {
            EnsureInitialized();
            data = null;
            if (!IsSafeSegment(saveId)) return false;
            var path = PathFor(saveId);
            if (TryRead(path, saveId, out data, out var migrated))
            {
                if (migrated) Save(data);
                return true;
            }
            var backup = path + ".bak";
            if (!TryRead(backup, saveId, out data, out migrated)) return false;
            try
            {
                File.Copy(backup, path, true);
                if (migrated) Save(data);
            }
            catch (Exception exception) { Debug.LogWarning("[SANTA] Save backup restore failed: " + exception.Message); }
            return true;
        }

        public bool HasBackup(string saveId)
        {
            EnsureInitialized();
            return IsSafeSegment(saveId) &&
                (File.Exists(PathFor(saveId) + ".bak") || HistoryFiles(saveId).Length > 0);
        }

        public bool TryRestorePreviousVersion(string saveId, out SinglePlayerSaveData restored)
        {
            EnsureInitialized();
            restored = null;
            if (!IsSafeSegment(saveId) || !TryLoad(saveId, out var current)) return false;
            SinglePlayerSaveData previous = null;
            var history = HistoryFiles(saveId);
            Array.Sort(history, StringComparer.Ordinal);
            for (var i = history.Length - 1; i >= 0; i--)
            {
                if (!TryRead(history[i], saveId, out var candidate, out var migrated)) continue;
                if (candidate.worldTick >= current.worldTick) continue;
                if (IsSameReservationAndOwner(current, candidate)) { previous = candidate; break; }
            }
            if (previous == null && TryRead(PathFor(saveId) + ".bak", saveId, out var backup, out var backupMigrated) &&
                backup != null && (backup.worldTick < current.worldTick || backup.saveVersion < current.saveVersion) &&
                IsSameReservationAndOwner(current, backup))
                previous = backup;
            if (previous == null) return false;
            previous.saveVersion = Math.Max(current.saveVersion, previous.saveVersion);
            previous.reservationIdempotencyKey = current.reservationIdempotencyKey;
            previous.updatedAtUtc = DateTime.UtcNow.ToString("O", CultureInfo.InvariantCulture);
            previous.lastPlayedUtc = previous.updatedAtUtc;
            Save(previous);
            restored = previous;
            return true;
        }

        private static bool IsSameReservationAndOwner(SinglePlayerSaveData current, SinglePlayerSaveData previous)
        {
            return current != null && previous != null && current.character != null && previous.character != null &&
                current.reservationStatus == previous.reservationStatus &&
                current.character.characterId == previous.character.characterId &&
                current.accountId == previous.accountId;
        }

        private string HistoryDirectory(string saveId) => Path.Combine(accountDirectory, saveId + ".history");

        private string[] HistoryFiles(string saveId)
        {
            if (!IsSafeSegment(saveId)) return Array.Empty<string>();
            var directory = HistoryDirectory(saveId);
            return Directory.Exists(directory) ? Directory.GetFiles(directory, "checkpoint_*.json", SearchOption.TopDirectoryOnly) : Array.Empty<string>();
        }

        private void WriteHistoryCheckpoint(string saveId, long worldTick, int saveVersion, string serialized)
        {
            var directory = HistoryDirectory(saveId);
            Directory.CreateDirectory(directory);
            var path = Path.Combine(directory, "checkpoint_" + worldTick.ToString("D12", CultureInfo.InvariantCulture) +
                "_v" + saveVersion.ToString("D8", CultureInfo.InvariantCulture) + ".json");
            if (File.Exists(path)) return;
            var temporary = path + ".tmp";
            File.WriteAllText(temporary, serialized, new UTF8Encoding(false));
            File.Move(temporary, path);
            var files = HistoryFiles(saveId);
            Array.Sort(files, StringComparer.Ordinal);
            for (var i = 0; i < files.Length - MaxHistoryCheckpoints; i++)
                if (File.Exists(files[i])) File.Delete(files[i]);
        }

        public bool Delete(string saveId)
        {
            EnsureInitialized();
            if (!IsSafeSegment(saveId)) return false;
            var path = PathFor(saveId);
            try
            {
                if (File.Exists(path)) File.Delete(path);
                if (File.Exists(path + ".bak")) File.Delete(path + ".bak");
                if (File.Exists(path + ".tmp")) File.Delete(path + ".tmp");
                return true;
            }
            catch (Exception exception)
            {
                Debug.LogError("[SANTA] Local save deletion failed: " + exception.Message);
                return false;
            }
        }

        private bool TryRead(string path, string expectedSaveId, out SinglePlayerSaveData data, out bool migrated)
        {
            data = null;
            migrated = false;
            if (!File.Exists(path)) return false;
            try
            {
                var raw = File.ReadAllText(path, Encoding.UTF8);
                var current = JsonUtility.FromJson<SaveEnvelope>(raw);
                if (current == null || current.data == null || string.IsNullOrWhiteSpace(current.checksum)) return false;
                if (current.data.schemaVersion == 4)
                {
                    var currentJson = JsonUtility.ToJson(current.data);
                    if (!FixedTimeEquals(current.checksum, Checksum(currentJson))) return false;
                    Validate(current.data);
                    if (current.data.saveId != expectedSaveId || current.data.accountId != accountId) return false;
                    data = current.data;
                    return true;
                }

                if (current.data.schemaVersion == 3)
                {
                    var legacyV3 = JsonUtility.FromJson<SaveEnvelopeV3>(raw);
                    if (legacyV3 == null || legacyV3.data == null || string.IsNullOrWhiteSpace(legacyV3.checksum)) return false;
                    var legacyV3Json = JsonUtility.ToJson(legacyV3.data);
                    if (!FixedTimeEquals(legacyV3.checksum, Checksum(legacyV3Json))) return false;
                    if (legacyV3.data.saveId != expectedSaveId || legacyV3.data.accountId != accountId) return false;
                    data = MigrateV3ToV4(legacyV3.data);
                    migrated = true;
                    Validate(data);
                    return true;
                }

                if (current.data.schemaVersion == 2)
                {
                    var legacyV2 = JsonUtility.FromJson<SaveEnvelopeV2>(raw);
                    if (legacyV2 == null || legacyV2.data == null || string.IsNullOrWhiteSpace(legacyV2.checksum)) return false;
                    var legacyV2Json = JsonUtility.ToJson(legacyV2.data);
                    if (!FixedTimeEquals(legacyV2.checksum, Checksum(legacyV2Json))) return false;
                    if (legacyV2.data.saveId != expectedSaveId || legacyV2.data.accountId != accountId) return false;
                    data = MigrateV2ToV4(legacyV2.data);
                    migrated = true;
                    Validate(data);
                    return true;
                }

                if (current.data.schemaVersion != 1) return false;
                var legacy = JsonUtility.FromJson<SaveEnvelopeV1>(raw);
                if (legacy == null || legacy.data == null || string.IsNullOrWhiteSpace(legacy.checksum)) return false;
                var legacyJson = JsonUtility.ToJson(legacy.data);
                if (!FixedTimeEquals(legacy.checksum, Checksum(legacyJson))) return false;
                if (legacy.data.saveId != expectedSaveId || legacy.data.accountId != accountId) return false;
                data = MigrateV1ToV4(legacy.data);
                migrated = true;
                Validate(data);
                return true;
            }
            catch (Exception exception)
            {
                Debug.LogWarning("[SANTA] Local save read or migration failed: " + exception.Message);
                return false;
            }
        }

        private SinglePlayerSaveData MigrateV3ToV4(SinglePlayerSaveDataV3 legacy)
        {
            return new SinglePlayerSaveData
            {
                schemaVersion = 4,
                saveId = legacy.saveId,
                accountId = legacy.accountId,
                worldId = legacy.worldId,
                mode = legacy.mode,
                selectedModernScenario = legacy.selectedModernScenario,
                selectedStartState = legacy.selectedStartState,
                contentVersion = legacy.contentVersion,
                randomSeed = legacy.randomSeed,
                createdAtUtc = legacy.createdAtUtc,
                updatedAtUtc = legacy.updatedAtUtc,
                lastPlayedUtc = legacy.lastPlayedUtc,
                worldTime = legacy.worldTime,
                worldTick = legacy.worldTick,
                saveVersion = legacy.saveVersion,
                lastCheckpointWorldTick = legacy.lastCheckpointWorldTick,
                reservationStatus = legacy.reservationStatus,
                reservationIdempotencyKey = legacy.reservationIdempotencyKey,
                worldState = ConvertLegacyWorldState(legacy.worldState, legacy.worldTime),
                hasPosition = legacy.hasPosition,
                positionX = legacy.positionX,
                positionZ = legacy.positionZ,
                heading = legacy.heading,
                character = legacy.character
            };
        }

        private SinglePlayerSaveData MigrateV2ToV4(SinglePlayerSaveDataV2 legacy)
        {
            return new SinglePlayerSaveData
            {
                schemaVersion = 4,
                saveId = legacy.saveId,
                accountId = legacy.accountId,
                worldId = legacy.worldId,
                mode = legacy.mode,
                selectedModernScenario = legacy.selectedModernScenario,
                selectedStartState = legacy.selectedStartState,
                contentVersion = legacy.contentVersion,
                randomSeed = legacy.randomSeed,
                createdAtUtc = legacy.createdAtUtc,
                updatedAtUtc = legacy.updatedAtUtc,
                lastPlayedUtc = legacy.lastPlayedUtc,
                worldTime = legacy.worldTime,
                worldTick = legacy.worldTick,
                saveVersion = legacy.saveVersion,
                lastCheckpointWorldTick = 0,
                reservationStatus = legacy.reservationStatus,
                reservationIdempotencyKey = legacy.reservationIdempotencyKey,
                worldState = ConvertLegacyWorldState(legacy.worldState, legacy.worldTime),
                hasPosition = legacy.hasPosition,
                positionX = legacy.positionX,
                positionZ = legacy.positionZ,
                heading = legacy.heading,
                character = legacy.character
            };
        }

        private SinglePlayerSaveData MigrateV1ToV4(SinglePlayerSaveDataV1 legacy)
        {
            var migratedData = new SinglePlayerSaveData
            {
                schemaVersion = 4,
                saveId = legacy.saveId,
                accountId = legacy.accountId,
                worldId = legacy.worldId,
                mode = legacy.mode,
                selectedModernScenario = legacy.selectedModernScenario,
                selectedStartState = legacy.selectedStartState,
                contentVersion = legacy.contentVersion,
                randomSeed = legacy.randomSeed > 0 ? legacy.randomSeed : DateTime.UtcNow.Ticks,
                createdAtUtc = legacy.createdAtUtc,
                updatedAtUtc = legacy.updatedAtUtc,
                lastPlayedUtc = legacy.updatedAtUtc,
                worldTime = legacy.worldTime,
                worldTick = legacy.worldTick,
                saveVersion = Math.Max(legacy.saveVersion, 0),
                lastCheckpointWorldTick = 0,
                reservationStatus = legacy.reservationStatus,
                reservationIdempotencyKey = legacy.reservationIdempotencyKey,
                hasPosition = legacy.hasPosition,
                positionX = legacy.positionX,
                positionZ = legacy.positionZ,
                heading = legacy.heading,
                character = new SinglePlayerCharacterData
                {
                    characterId = legacy.character.characterId,
                    displayName = legacy.character.displayName,
                    ageAtCreation = legacy.character.ageAtCreation,
                    birthplaceCityId = legacy.character.birthplaceCityId,
                    birthplaceCountryId = legacy.character.birthplaceCountryId,
                    currentCityId = legacy.character.currentCityId,
                    currentCountryId = legacy.character.currentCountryId,
                    currencyId = legacy.character.currencyId,
                    walletBalanceMinor = legacy.character.walletBalanceMinor,
                    appearanceVersion = legacy.character.appearanceVersion,
                    appearance = CloneAppearance(legacy.character.appearance)
                }
            };
            migratedData.worldState = SinglePlayerWorldSimulation.CreateInitial(migratedData.randomSeed, null, migratedData.character);
            migratedData.worldState.worldTime = migratedData.worldTime;
            return migratedData;
        }

        private static SinglePlayerWorldState ConvertLegacyWorldState(SinglePlayerWorldStateLegacy legacy, string worldTime)
        {
            if (legacy == null) return null;
            return new SinglePlayerWorldState
            {
                schemaVersion = legacy.schemaVersion,
                economySchemaVersion = 0,
                randomState = legacy.randomState,
                simulationTick = legacy.simulationTick,
                worldTime = worldTime,
                ledgerSequence = legacy.ledgerSequence,
                dayIndex = legacy.dayIndex,
                hourOfDay = legacy.hourOfDay,
                lastSimulationUtc = legacy.lastSimulationUtc,
                markets = legacy.markets,
                cities = legacy.cities,
                npcs = legacy.npcs,
                events = legacy.events,
                ledger = legacy.ledger
            };
        }

        private void WriteAtomic(string path, string content)
        {
            var temporary = path + ".tmp";
            var backup = path + ".bak";
            File.WriteAllText(temporary, content, new UTF8Encoding(false));
            var movedOld = false;
            try
            {
                if (File.Exists(path))
                {
                    if (File.Exists(backup)) File.Delete(backup);
                    File.Move(path, backup);
                    movedOld = true;
                }
                File.Move(temporary, path);
            }
            catch
            {
                if (!File.Exists(path) && movedOld && File.Exists(backup)) File.Move(backup, path);
                throw;
            }
            finally
            {
                if (File.Exists(temporary)) File.Delete(temporary);
            }
        }

        private string PathFor(string saveId) => Path.Combine(accountDirectory, saveId + ".json");

        private void Validate(SinglePlayerSaveData data)
        {
            if (data == null || data.schemaVersion != 4 || data.mode != "singleplayer" ||
                data.accountId != accountId || !IsSafeSegment(data.saveId) ||
                data.worldId != "singleplayer_" + data.saveId ||
                string.IsNullOrWhiteSpace(data.contentVersion) || string.IsNullOrWhiteSpace(data.selectedModernScenario) ||
                string.IsNullOrWhiteSpace(data.selectedStartState) || data.randomSeed <= 0 || data.character == null ||
                data.worldState == null || data.worldState.schemaVersion != 1 ||
                data.lastCheckpointWorldTick < 0 || data.lastCheckpointWorldTick > data.worldTick ||
                data.worldState.markets == null || data.worldState.cities == null || data.worldState.npcs == null ||
                data.worldState.events == null || data.worldState.ledger == null ||
                !DateTime.TryParse(data.lastPlayedUtc, CultureInfo.InvariantCulture, DateTimeStyles.RoundtripKind, out _) ||
                data.character.ageAtCreation < 18 || data.character.ageAtCreation > 75 ||
                string.IsNullOrWhiteSpace(data.character.characterId) ||
                string.IsNullOrWhiteSpace(data.character.currentCityId) ||
                string.IsNullOrWhiteSpace(data.character.currencyId) ||
                data.character.walletBalanceMinor < 0 || data.worldTick < 0 ||
                !new[] { "pending", "reserved", "rejected" }.Contains(data.reservationStatus) ||
                string.IsNullOrWhiteSpace(data.reservationIdempotencyKey) || !IsSafeSegment(data.reservationIdempotencyKey) ||
                !DateTime.TryParse(data.worldTime, CultureInfo.InvariantCulture, DateTimeStyles.RoundtripKind, out _) ||
                !DateTime.TryParse(data.createdAtUtc, CultureInfo.InvariantCulture, DateTimeStyles.RoundtripKind, out _) ||
                !DateTime.TryParse(data.updatedAtUtc, CultureInfo.InvariantCulture, DateTimeStyles.RoundtripKind, out _))
                throw new InvalidDataException("The single-player save violates its schema or ownership boundary.");
            SinglePlayerWorldSimulation.Validate(data.worldState);
            if (data.hasPosition && (!IsFinite(data.positionX) || !IsFinite(data.positionZ) || !IsFinite(data.heading)))
                throw new InvalidDataException("The single-player save contains invalid player coordinates.");
        }

        private void EnsureInitialized()
        {
            if (string.IsNullOrWhiteSpace(accountId) || string.IsNullOrWhiteSpace(accountDirectory))
                throw new InvalidOperationException("Initialize the local save store with an authenticated account first.");
        }

        [Serializable]
        private sealed class SaveEnvelopeV3
        {
            public SinglePlayerSaveDataV3 data;
            public string checksum;
        }

        [Serializable]
        private sealed class SinglePlayerSaveDataV3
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
            public SinglePlayerWorldStateLegacy worldState;
            public bool hasPosition;
            public float positionX;
            public float positionZ;
            public float heading;
            public SinglePlayerCharacterData character;
        }

        [Serializable]
        private sealed class SinglePlayerWorldStateLegacy
        {
            public int schemaVersion;
            public long randomState;
            public long simulationTick;
            public long ledgerSequence;
            public long dayIndex;
            public int hourOfDay;
            public string lastSimulationUtc;
            public SinglePlayerMarketState[] markets;
            public SinglePlayerCityEconomyState[] cities;
            public SinglePlayerNpcState[] npcs;
            public SinglePlayerWorldEventState[] events;
            public SinglePlayerEconomyLedgerEntry[] ledger;
        }

        [Serializable]
        private sealed class SaveEnvelopeV2
        {
            public SinglePlayerSaveDataV2 data;
            public string checksum;
        }

        [Serializable]
        private sealed class SinglePlayerSaveDataV2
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
            public string reservationStatus;
            public string reservationIdempotencyKey;
            public SinglePlayerWorldStateLegacy worldState;
            public bool hasPosition;
            public float positionX;
            public float positionZ;
            public float heading;
            public SinglePlayerCharacterData character;
        }

        [Serializable]
        private sealed class SaveEnvelopeV1
        {
            public SinglePlayerSaveDataV1 data;
            public string checksum;
        }

        [Serializable]
        private sealed class SinglePlayerSaveDataV1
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
            public string worldTime;
            public long worldTick;
            public int saveVersion;
            public string reservationStatus;
            public string reservationIdempotencyKey;
            public bool hasPosition;
            public float positionX;
            public float positionZ;
            public float heading;
            public SinglePlayerCharacterDataV1 character;
        }

        [Serializable]
        private sealed class SinglePlayerCharacterDataV1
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

        private static CharacterAppearance CloneAppearance(CharacterAppearance source)
        {
            source = source ?? CharacterAppearance.CreateDefault();
            return new CharacterAppearance
            {
                gender = source.gender, skinTone = source.skinTone, faceShape = source.faceShape, eyeShape = source.eyeShape,
                eyeColor = source.eyeColor, hairStyle = source.hairStyle, hairColor = source.hairColor, browShape = source.browShape,
                mouthShape = source.mouthShape, topStyle = source.topStyle, topColor = source.topColor,
                bottomStyle = source.bottomStyle, bottomColor = source.bottomColor, accessory = source.accessory
            };
        }

        private static string Checksum(string value)
        {
            using (var sha = SHA256.Create())
                return BitConverter.ToString(sha.ComputeHash(Encoding.UTF8.GetBytes(value))).Replace("-", "").ToLowerInvariant();
        }

        private static bool FixedTimeEquals(string left, string right)
        {
            if (left == null || right == null || left.Length != right.Length) return false;
            var difference = 0;
            for (var i = 0; i < left.Length; i++) difference |= left[i] ^ right[i];
            return difference == 0;
        }

        private static DateTime ParseUtc(string value)
        {
            return DateTime.TryParse(value, CultureInfo.InvariantCulture, DateTimeStyles.RoundtripKind, out var parsed)
                ? parsed : DateTime.MinValue;
        }

        private static bool IsSafeSegment(string value)
        {
            if (string.IsNullOrWhiteSpace(value) || value.Length > 64) return false;
            foreach (var character in value)
                if (!char.IsLetterOrDigit(character) && character != '-' && character != '_') return false;
            return true;
        }

        private static bool IsFinite(float value) => !float.IsNaN(value) && !float.IsInfinity(value);
    }
}