using System;
using System.Collections;
using System.Collections.Generic;
using UnityEngine;

namespace Santa.Client.World
{
    public sealed class CharacterPresenceSyncController : MonoBehaviour
    {
        private sealed class RemoteAvatar
        {
            public Transform root;
            public Vector3 targetPosition;
            public Quaternion targetRotation;
            public string appearanceKey;
        }

        [SerializeField] private float heartbeatSeconds = 2f;
        [SerializeField] private float interpolationSpeed = 10f;
        private readonly Dictionary<string, RemoteAvatar> remoteAvatars = new Dictionary<string, RemoteAvatar>();
        private WorldApiClient apiClient;
        private CharacterSnapshot character;
        private string cityId;
        private Transform localPlayer;
        private Transform cityRoot;
        private float metersToUnityUnits = 0.1f;
        private Vector2 cityBoundsMeters;
        private long sequence;
        private int generation;
        private bool requestInFlight;
        private bool warned;
        private Coroutine syncRoutine;

        public void StartSync(WorldApiClient client, CharacterSnapshot selectedCharacter, string selectedCityId,
            Transform player, Transform cityTransform, float scale, Vector2 boundsMeters)
        {
            StopSync();
            generation++;
            apiClient = client;
            character = selectedCharacter;
            cityId = selectedCityId;
            localPlayer = player;
            cityRoot = cityTransform;
            metersToUnityUnits = Mathf.Max(0.001f, scale);
            cityBoundsMeters = boundsMeters;
            sequence = Math.Max(sequence, DateTimeOffset.UtcNow.ToUnixTimeMilliseconds());
            requestInFlight = false;
            warned = false;
            syncRoutine = StartCoroutine(SyncLoop(generation));
        }

        public void StopSync()
        {
            generation++;
            if (syncRoutine != null) StopCoroutine(syncRoutine);
            syncRoutine = null;
            requestInFlight = false;
            localPlayer = null;
            ClearRemoteAvatars();
        }

        private IEnumerator SyncLoop(int runGeneration)
        {
            while (runGeneration == generation && localPlayer != null && apiClient != null)
            {
                if (!requestInFlight) SendPresence(runGeneration);
                yield return new WaitForSeconds(Mathf.Max(0.5f, heartbeatSeconds));
            }
        }

        private void SendPresence(int runGeneration)
        {
            if (cityRoot == null || localPlayer == null || character == null) return;
            requestInFlight = true;
            var local = cityRoot.InverseTransformPoint(localPlayer.position);
            var maxX = cityBoundsMeters.x * metersToUnityUnits;
            var maxZ = cityBoundsMeters.y * metersToUnityUnits;
            var clampedX = Mathf.Clamp(local.x, 0f, maxX);
            var clampedZ = Mathf.Clamp(local.z, 0f, maxZ);
            if (!Mathf.Approximately(local.x, clampedX) || !Mathf.Approximately(local.z, clampedZ))
            {
                local.x = clampedX;
                local.z = clampedZ;
                localPlayer.position = cityRoot.TransformPoint(local);
            }

            var localForward = cityRoot.InverseTransformDirection(localPlayer.forward);
            localForward.y = 0f;
            var heading = localForward.sqrMagnitude < 0.001f
                ? localPlayer.eulerAngles.y
                : Quaternion.LookRotation(localForward).eulerAngles.y;
            sequence = Math.Max(sequence + 1, DateTimeOffset.UtcNow.ToUnixTimeMilliseconds());
            var payload = new CharacterPresenceRequest
            {
                cityId = cityId,
                x = local.x / metersToUnityUnits,
                z = local.z / metersToUnityUnits,
                heading = heading,
                sequence = sequence
            };

            apiClient.UpdateCharacterPresence(character.characterId, payload, _ =>
            {
                if (runGeneration != generation || localPlayer == null) return;
                apiClient.GetCityPresence(cityId, character.characterId, response =>
                {
                    if (runGeneration != generation) return;
                    ApplyPresence(response);
                    requestInFlight = false;
                    warned = false;
                }, HandleSyncError(runGeneration));
            }, HandleSyncError(runGeneration));
        }

        private Action<string> HandleSyncError(int runGeneration)
        {
            return message =>
            {
                if (runGeneration != generation) return;
                if (!warned) Debug.LogWarning("[SANTA] Multiplayer presence sync: " + message);
                warned = true;
                requestInFlight = false;
            };
        }

        private void ApplyPresence(CharacterPresenceListResponse response)
        {
            var seen = new HashSet<string>();
            foreach (var item in response != null ? response.items ?? Array.Empty<CharacterPresenceSnapshot>() : Array.Empty<CharacterPresenceSnapshot>())
            {
                if (item == null || string.IsNullOrWhiteSpace(item.characterId) || item.characterId == character.characterId) continue;
                seen.Add(item.characterId);
                var appearanceKey = AppearanceKey(item.appearance);
                if (!remoteAvatars.TryGetValue(item.characterId, out var avatar))
                {
                    avatar = CreateRemoteAvatar(item.characterId, item.appearance, appearanceKey);
                    remoteAvatars.Add(item.characterId, avatar);
                }
                else if (avatar.appearanceKey != appearanceKey)
                {
                    if (avatar.root != null) Destroy(avatar.root.gameObject);
                    avatar = CreateRemoteAvatar(item.characterId, item.appearance, appearanceKey);
                    remoteAvatars[item.characterId] = avatar;
                }
                avatar.targetPosition = new Vector3(item.x * metersToUnityUnits, 0.12f, item.z * metersToUnityUnits);
                avatar.targetRotation = Quaternion.Euler(0f, item.heading, 0f);
            }

            var staleIds = new List<string>();
            foreach (var entry in remoteAvatars)
                if (!seen.Contains(entry.Key)) staleIds.Add(entry.Key);
            foreach (var staleId in staleIds)
            {
                if (remoteAvatars[staleId].root != null) Destroy(remoteAvatars[staleId].root.gameObject);
                remoteAvatars.Remove(staleId);
            }
        }

        private RemoteAvatar CreateRemoteAvatar(string characterId, CharacterAppearance appearance, string appearanceKey)
        {
            var root = new GameObject("SANTA_Remote_" + characterId);
            root.transform.SetParent(cityRoot, false);
            root.AddComponent<CharacterAvatarBuilder>().Build(appearance ?? CharacterAppearance.CreateDefault(), metersToUnityUnits);
            return new RemoteAvatar { root = root.transform, targetPosition = root.transform.localPosition, targetRotation = root.transform.localRotation, appearanceKey = appearanceKey };
        }

        private static string AppearanceKey(CharacterAppearance appearance)
        {
            if (appearance == null) return "default";
            return string.Join("|", new[]
            {
                appearance.gender, appearance.skinTone, appearance.faceShape, appearance.eyeShape, appearance.eyeColor,
                appearance.hairStyle, appearance.hairColor, appearance.browShape, appearance.mouthShape,
                appearance.topStyle, appearance.topColor, appearance.bottomStyle, appearance.bottomColor, appearance.accessory
            });
        }

        private void Update()
        {
            var blend = 1f - Mathf.Exp(-interpolationSpeed * Time.deltaTime);
            foreach (var avatar in remoteAvatars.Values)
            {
                if (avatar.root == null) continue;
                avatar.root.localPosition = Vector3.Lerp(avatar.root.localPosition, avatar.targetPosition, blend);
                avatar.root.localRotation = Quaternion.Slerp(avatar.root.localRotation, avatar.targetRotation, blend);
            }
        }

        private void OnDisable() { StopSync(); }

        private void ClearRemoteAvatars()
        {
            foreach (var avatar in remoteAvatars.Values)
                if (avatar.root != null) Destroy(avatar.root.gameObject);
            remoteAvatars.Clear();
        }
    }
}
