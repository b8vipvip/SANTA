using System;
using UnityEngine;

namespace Santa.Client.World
{
    public sealed class CityWorldEntryController : MonoBehaviour
    {
        [SerializeField] private WorldApiClient apiClient;
        [SerializeField] private CityBlockoutSceneBuilder sceneBuilder;
        [SerializeField] private CharacterRosterController rosterController;
        [SerializeField] private Camera worldCamera;
        [SerializeField] private Transform playerParent;

        public CharacterSnapshot CurrentCharacter { get; private set; }
        public GameObject CurrentPlayer { get; private set; }
        public SinglePlayerSaveStore LocalSaveStore { get; private set; }
        public SinglePlayerSaveData CurrentSinglePlayerSave => activeSinglePlayerSave;

        private SinglePlayerSaveData activeSinglePlayerSave;
        private CityBlockout activeSinglePlayerCity;
        private float saveElapsed;
        private float worldTickAccumulator;

        public event Action<CharacterSnapshot> WorldEntered;
        public event Action<string> Failed;

        private void Awake()
        {
            LocalSaveStore = GetComponent<SinglePlayerSaveStore>();
            if (LocalSaveStore == null) LocalSaveStore = gameObject.AddComponent<SinglePlayerSaveStore>();
        }

        public void InitializeLocalSaveStore(string accountId)
        {
            if (LocalSaveStore == null) LocalSaveStore = gameObject.AddComponent<SinglePlayerSaveStore>();
            LocalSaveStore.Initialize(accountId);
        }

        private void OnEnable()
        {
            if (rosterController != null) rosterController.CharacterSelected += EnterWorld;
        }

        private void OnDisable()
        {
            if (rosterController != null) rosterController.CharacterSelected -= EnterWorld;
            SaveActiveSinglePlayer();
            GetComponent<SinglePlayerNpcDirector>()?.Clear();
            GetComponent<CharacterPresenceSyncController>()?.StopSync();
        }

        public void EnterWorld(CharacterSnapshot character)
        {
            if (apiClient == null) { Failed?.Invoke("WorldApiClient is not assigned."); return; }
            if (sceneBuilder == null) { Failed?.Invoke("CityBlockoutSceneBuilder is not assigned."); return; }
            if (!apiClient.IsAuthenticated) { Failed?.Invoke("Sign in before entering the world."); return; }
            if (character == null) { Failed?.Invoke("Select a character before entering the world."); return; }

            SaveActiveSinglePlayer();
            activeSinglePlayerSave = null;
            activeSinglePlayerCity = null;
            GetComponent<SinglePlayerNpcDirector>()?.Clear();
            GetComponent<CharacterPresenceSyncController>()?.StopSync();
            var cityId = string.IsNullOrWhiteSpace(character.currentCityId) ? character.birthplaceCityId : character.currentCityId;
            if (string.IsNullOrWhiteSpace(cityId)) { Failed?.Invoke("The selected character has no valid city."); return; }

            apiClient.GetCityBlockout(cityId, city =>
            {
                if (city == null || !sceneBuilder.Build(city))
                {
                    Failed?.Invoke("The server city blockout could not be built.");
                    return;
                }
                CurrentCharacter = character;
                SpawnPlayer(character, city, true, null);
                WorldEntered?.Invoke(character);
            }, message => Failed?.Invoke(message));
        }

        public void EnterSinglePlayer(SinglePlayerSaveData requestedSave)
        {
            if (sceneBuilder == null) { Failed?.Invoke("CityBlockoutSceneBuilder is not assigned."); return; }
            if (LocalSaveStore == null || requestedSave == null) { Failed?.Invoke("The local save store or selected save is unavailable."); return; }
            if (requestedSave.reservationStatus != "reserved") { Failed?.Invoke("The single-player character slot has not been reserved yet."); return; }
            SaveActiveSinglePlayer();
            SinglePlayerSaveData save;
            try
            {
                if (!LocalSaveStore.TryLoad(requestedSave.saveId, out save)) { Failed?.Invoke("The selected local save is missing or damaged."); return; }
            }
            catch (Exception exception) { Failed?.Invoke("The local save could not be opened: " + exception.Message); return; }

            var resource = Resources.Load<TextAsset>("WorldData/city-blockouts");
            if (resource == null) { Failed?.Invoke("Local city map data is missing from this build."); return; }
            var file = JsonUtility.FromJson<CityBlockoutFile>(resource.text);
            CityBlockout city = null;
            foreach (var candidate in file != null ? file.blockouts ?? Array.Empty<CityBlockout>() : Array.Empty<CityBlockout>())
                if (candidate != null && candidate.cityId == save.character.currentCityId) { city = candidate; break; }
            if (city == null || !sceneBuilder.Build(city)) { Failed?.Invoke("The saved city map could not be loaded locally."); return; }

            try
            {
                SinglePlayerWorldSimulation.EnsureInitialized(save, file);
                var caughtUpHours = SinglePlayerWorldSimulation.CatchUpOffline(save, DateTime.UtcNow, 72);
                if (caughtUpHours > 0) LocalSaveStore.Save(save);
            }
            catch (Exception exception) { Failed?.Invoke("The local world simulation could not be restored: " + exception.Message); return; }

            GetComponent<CharacterPresenceSyncController>()?.StopSync();
            activeSinglePlayerSave = save;
            activeSinglePlayerCity = city;
            saveElapsed = 0f;
            worldTickAccumulator = 0f;
            var character = new CharacterSnapshot
            {
                characterId = save.character.characterId,
                displayName = save.character.displayName,
                ageAtCreation = save.character.ageAtCreation,
                birthplaceCityId = save.character.birthplaceCityId,
                birthplaceCountryId = save.character.birthplaceCountryId,
                citizenshipCountryId = save.character.birthplaceCountryId,
                currentCityId = save.character.currentCityId,
                currentCountryId = save.character.currentCountryId,
                appearanceVersion = save.character.appearanceVersion,
                appearance = save.character.appearance
            };
            CurrentCharacter = character;
            SpawnPlayer(character, city, false, save);
            var npcDirector = GetComponent<SinglePlayerNpcDirector>();
            if (npcDirector == null) npcDirector = gameObject.AddComponent<SinglePlayerNpcDirector>();
            npcDirector.Configure(save.worldState, city.cityId, sceneBuilder.transform, sceneBuilder.MetersToUnityUnits);
            WorldEntered?.Invoke(character);
        }

        private void SpawnPlayer(CharacterSnapshot character, CityBlockout city, bool multiplayer, SinglePlayerSaveData save)
        {
            if (CurrentPlayer != null)
            {
                if (Application.isPlaying) Destroy(CurrentPlayer);
                else DestroyImmediate(CurrentPlayer);
            }

            var scale = sceneBuilder.MetersToUnityUnits;
            var localSpawn = save != null && save.hasPosition
                ? new Vector2(save.positionX, save.positionZ)
                : FindSpawn(city);
            localSpawn.x = Mathf.Clamp(localSpawn.x, 0f, city.boundsMeters.width);
            localSpawn.y = Mathf.Clamp(localSpawn.y, 0f, city.boundsMeters.height);
            var worldSpawn = sceneBuilder.transform.TransformPoint(new Vector3(localSpawn.x * scale, 0.12f, localSpawn.y * scale));
            CurrentPlayer = new GameObject("SANTA_Player_" + character.characterId);
            if (playerParent != null) CurrentPlayer.transform.SetParent(playerParent, true);
            CurrentPlayer.transform.position = worldSpawn;
            if (save != null)
                CurrentPlayer.transform.rotation = sceneBuilder.transform.rotation * Quaternion.Euler(0f, save.heading, 0f);

            var controller = CurrentPlayer.AddComponent<CharacterController>();
            controller.height = 1.8f * scale;
            controller.radius = 0.35f * scale;
            controller.center = new Vector3(0f, 0.9f * scale, 0f);
            controller.stepOffset = 0.3f * scale;
            controller.slopeLimit = 45f;

            var avatarBuilder = CurrentPlayer.AddComponent<CharacterAvatarBuilder>();
            avatarBuilder.Build(character.appearance ?? CharacterAppearance.CreateDefault(), scale);
            CurrentPlayer.AddComponent<CharacterProceduralAnimator>().Configure(avatarBuilder);

            var camera = ResolveCamera();
            CurrentPlayer.AddComponent<MobileThirdPersonController>().Configure(camera.transform, scale);
            if (multiplayer)
            {
                var presenceSync = GetComponent<CharacterPresenceSyncController>();
                if (presenceSync == null) presenceSync = gameObject.AddComponent<CharacterPresenceSyncController>();
                presenceSync.StartSync(apiClient, character, city.cityId, CurrentPlayer.transform, sceneBuilder.transform, scale,
                    new Vector2(city.boundsMeters.width, city.boundsMeters.height));
            }
            else GetComponent<CharacterPresenceSyncController>()?.StopSync();
        }

        private void Update()
        {
            if (activeSinglePlayerSave == null || CurrentPlayer == null) return;
            var gameSeconds = Time.deltaTime * 12f;
            if (gameSeconds > 0f && DateTime.TryParse(activeSinglePlayerSave.worldTime, out var worldTime))
            {
                activeSinglePlayerSave.worldTime = worldTime.AddSeconds(gameSeconds).ToString("O");
                worldTickAccumulator += gameSeconds / 60f;
                while (worldTickAccumulator >= 1f)
                {
                    activeSinglePlayerSave.worldTick++;
                    if (activeSinglePlayerSave.worldTick % 60 == 0)
                    {
                        try
                        {
                            SinglePlayerWorldSimulation.AdvanceHour(activeSinglePlayerSave.worldState);
                            GetComponent<SinglePlayerNpcDirector>()?.RefreshSimulationState(activeSinglePlayerSave.worldState);
                        }
                        catch (Exception exception) { Debug.LogError("[SANTA] Offline world simulation tick failed: " + exception.Message); }
                    }
                    worldTickAccumulator -= 1f;
                }
            }
            saveElapsed += Time.unscaledDeltaTime;
            if (saveElapsed >= 5f)
            {
                SaveActiveSinglePlayer();
                saveElapsed = 0f;
            }
        }

        private void SaveActiveSinglePlayer()
        {
            if (activeSinglePlayerSave == null || CurrentPlayer == null || LocalSaveStore == null || sceneBuilder == null) return;
            var scale = Mathf.Max(0.001f, sceneBuilder.MetersToUnityUnits);
            var local = sceneBuilder.transform.InverseTransformPoint(CurrentPlayer.transform.position);
            if (activeSinglePlayerCity != null)
            {
                local.x = Mathf.Clamp(local.x, 0f, activeSinglePlayerCity.boundsMeters.width * scale);
                local.z = Mathf.Clamp(local.z, 0f, activeSinglePlayerCity.boundsMeters.height * scale);
                CurrentPlayer.transform.position = sceneBuilder.transform.TransformPoint(local);
            }
            activeSinglePlayerSave.positionX = local.x / scale;
            activeSinglePlayerSave.positionZ = local.z / scale;
            var localForward = sceneBuilder.transform.InverseTransformDirection(CurrentPlayer.transform.forward);
            localForward.y = 0f;
            activeSinglePlayerSave.heading = localForward.sqrMagnitude < 0.001f ? 0f : Quaternion.LookRotation(localForward).eulerAngles.y;
            activeSinglePlayerSave.hasPosition = true;
            activeSinglePlayerSave.lastPlayedUtc = DateTime.UtcNow.ToString("O", System.Globalization.CultureInfo.InvariantCulture);
            if (activeSinglePlayerSave.worldState != null) activeSinglePlayerSave.worldState.worldTime = activeSinglePlayerSave.worldTime;
            try { LocalSaveStore.Save(activeSinglePlayerSave); }
            catch (Exception exception) { Debug.LogError("[SANTA] Local single-player autosave failed: " + exception.Message); }
        }

        public void LeaveWorld()
        {
            SaveActiveSinglePlayer();
            activeSinglePlayerSave = null;
            activeSinglePlayerCity = null;
            GetComponent<SinglePlayerNpcDirector>()?.Clear();
            GetComponent<CharacterPresenceSyncController>()?.StopSync();
            if (CurrentPlayer != null)
            {
                if (Application.isPlaying) Destroy(CurrentPlayer);
                else DestroyImmediate(CurrentPlayer);
            }
            CurrentPlayer = null;
            CurrentCharacter = null;
        }

        private void OnApplicationPause(bool paused)
        {
            if (paused) SaveActiveSinglePlayer();
            else if (activeSinglePlayerSave != null)
            {
                try
                {
                    var caughtUpHours = SinglePlayerWorldSimulation.CatchUpOffline(activeSinglePlayerSave, DateTime.UtcNow, 72);
                    if (caughtUpHours > 0)
                    {
                        GetComponent<SinglePlayerNpcDirector>()?.RefreshSimulationState(activeSinglePlayerSave.worldState);
                        SaveActiveSinglePlayer();
                    }
                }
                catch (Exception exception) { Debug.LogError("[SANTA] Local world resume catch-up failed: " + exception.Message); }
            }
        }

        private void OnDestroy() { SaveActiveSinglePlayer(); }

        private Camera ResolveCamera()
        {
            if (worldCamera != null) return worldCamera;
            worldCamera = Camera.main;
            if (worldCamera != null) return worldCamera;

            var cameraObject = new GameObject("SANTA_MainCamera");
            cameraObject.tag = "MainCamera";
            worldCamera = cameraObject.AddComponent<Camera>();
            cameraObject.AddComponent<AudioListener>();
            return worldCamera;
        }

        private static Vector2 FindSpawn(CityBlockout city)
        {
            var center = new Vector2(city.boundsMeters.width * 0.5f, city.boundsMeters.height * 0.5f);
            var bestDistance = float.MaxValue;
            var spawn = center;
            foreach (var road in city.roads ?? Array.Empty<CityRoad>())
            {
                if (road == null || road.start == null || road.end == null || road.start.Length < 2 || road.end.Length < 2) continue;
                var start = new Vector2(road.start[0], road.start[1]);
                var end = new Vector2(road.end[0], road.end[1]);
                var midpoint = (start + end) * 0.5f;
                var distance = (midpoint - center).sqrMagnitude;
                if (distance >= bestDistance) continue;
                var direction = (end - start).normalized;
                if (direction.sqrMagnitude < 0.001f) continue;
                var perpendicular = new Vector2(-direction.y, direction.x);
                spawn = midpoint + perpendicular * (Mathf.Max(road.widthMeters, 4f) * 0.5f + 3f);
                bestDistance = distance;
            }
            spawn.x = Mathf.Clamp(spawn.x, 0f, city.boundsMeters.width);
            spawn.y = Mathf.Clamp(spawn.y, 0f, city.boundsMeters.height);
            return spawn;
        }
    }
}
