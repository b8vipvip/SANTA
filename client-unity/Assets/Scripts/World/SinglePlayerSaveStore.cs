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
            var data = new SinglePlayerSaveData
            {
                schemaVersion = 1,
                saveId = saveId,
                accountId = accountId,
                worldId = "singleplayer_" + saveId,
                mode = "singleplayer",
                selectedModernScenario = "modern_baseline",
                selectedStartState = "present_day_baseline",
                contentVersion = Application.version,
                randomSeed = DateTime.UtcNow.Ticks,
                createdAtUtc = now,
                updatedAtUtc = now,
                worldTime = now,
                worldTick = 0,
                saveVersion = 0,
                reservationStatus = "pending",
                reservationIdempotencyKey = Guid.NewGuid().ToString("N"),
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
            Save(data);
            return data;
        }

        public void Save(SinglePlayerSaveData data)
        {
            EnsureInitialized();
            Validate(data);
            data.updatedAtUtc = DateTime.UtcNow.ToString("O", CultureInfo.InvariantCulture);
            data.saveVersion = Math.Max(0, data.saveVersion) + 1;
            var json = JsonUtility.ToJson(data);
            var envelope = new SaveEnvelope { data = data, checksum = Checksum(json) };
            WriteAtomic(PathFor(data.saveId), JsonUtility.ToJson(envelope));
        }

        public bool TryLoad(string saveId, out SinglePlayerSaveData data)
        {
            EnsureInitialized();
            data = null;
            if (!IsSafeSegment(saveId)) return false;
            var path = PathFor(saveId);
            if (TryRead(path, saveId, out data)) return true;
            var backup = path + ".bak";
            if (!TryRead(backup, saveId, out data)) return false;
            try { File.Copy(backup, path, true); } catch (Exception exception) { Debug.LogWarning("[SANTA] Save backup restore failed: " + exception.Message); }
            return true;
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

        private bool TryRead(string path, string expectedSaveId, out SinglePlayerSaveData data)
        {
            data = null;
            if (!File.Exists(path)) return false;
            try
            {
                var envelope = JsonUtility.FromJson<SaveEnvelope>(File.ReadAllText(path, Encoding.UTF8));
                if (envelope == null || envelope.data == null || string.IsNullOrWhiteSpace(envelope.checksum)) return false;
                var json = JsonUtility.ToJson(envelope.data);
                if (!FixedTimeEquals(envelope.checksum, Checksum(json))) return false;
                Validate(envelope.data);
                if (envelope.data.saveId != expectedSaveId || envelope.data.accountId != accountId) return false;
                data = envelope.data;
                return true;
            }
            catch (Exception exception)
            {
                Debug.LogWarning("[SANTA] Local save read failed: " + exception.Message);
                return false;
            }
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
            if (data == null || data.schemaVersion != 1 || data.mode != "singleplayer" ||
                data.accountId != accountId || !IsSafeSegment(data.saveId) ||
                data.worldId != "singleplayer_" + data.saveId ||
                string.IsNullOrWhiteSpace(data.contentVersion) || string.IsNullOrWhiteSpace(data.selectedModernScenario) ||
                string.IsNullOrWhiteSpace(data.selectedStartState) || data.randomSeed <= 0 || data.character == null ||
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
            if (data.hasPosition && (!IsFinite(data.positionX) || !IsFinite(data.positionZ) || !IsFinite(data.heading)))
                throw new InvalidDataException("The single-player save contains invalid player coordinates.");
        }

        private void EnsureInitialized()
        {
            if (string.IsNullOrWhiteSpace(accountId) || string.IsNullOrWhiteSpace(accountDirectory))
                throw new InvalidOperationException("Initialize the local save store with an authenticated account first.");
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