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

        public event Action<CharacterSnapshot> WorldEntered;
        public event Action<string> Failed;

        private void OnEnable()
        {
            if (rosterController != null) rosterController.CharacterSelected += EnterWorld;
        }

        private void OnDisable()
        {
            if (rosterController != null) rosterController.CharacterSelected -= EnterWorld;
            GetComponent<CharacterPresenceSyncController>()?.StopSync();
        }

        public void EnterWorld(CharacterSnapshot character)
        {
            if (apiClient == null) { Failed?.Invoke("WorldApiClient is not assigned."); return; }
            if (sceneBuilder == null) { Failed?.Invoke("CityBlockoutSceneBuilder is not assigned."); return; }
            if (!apiClient.IsAuthenticated) { Failed?.Invoke("Sign in before entering the world."); return; }
            if (character == null) { Failed?.Invoke("Select a character before entering the world."); return; }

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
                SpawnPlayer(character, city);
                WorldEntered?.Invoke(character);
            }, message => Failed?.Invoke(message));
        }

        private void SpawnPlayer(CharacterSnapshot character, CityBlockout city)
        {
            if (CurrentPlayer != null)
            {
                if (Application.isPlaying) Destroy(CurrentPlayer);
                else DestroyImmediate(CurrentPlayer);
            }

            var scale = sceneBuilder.MetersToUnityUnits;
            var localSpawn = FindSpawn(city);
            var worldSpawn = sceneBuilder.transform.TransformPoint(new Vector3(localSpawn.x * scale, 0.12f, localSpawn.y * scale));
            CurrentPlayer = new GameObject("SANTA_Player_" + character.characterId);
            if (playerParent != null) CurrentPlayer.transform.SetParent(playerParent, true);
            CurrentPlayer.transform.position = worldSpawn;

            var controller = CurrentPlayer.AddComponent<CharacterController>();
            controller.height = 1.8f * scale;
            controller.radius = 0.35f * scale;
            controller.center = new Vector3(0f, 0.9f * scale, 0f);
            controller.stepOffset = 0.3f * scale;
            controller.slopeLimit = 45f;

            var visual = GameObject.CreatePrimitive(PrimitiveType.Capsule);
            visual.name = "PlayerVisual";
            visual.transform.SetParent(CurrentPlayer.transform, false);
            visual.transform.localPosition = new Vector3(0f, 0.9f * scale, 0f);
            visual.transform.localScale = new Vector3(0.7f * scale, 0.9f * scale, 0.7f * scale);
            var visualCollider = visual.GetComponent<Collider>();
            if (visualCollider != null) Destroy(visualCollider);

            var camera = ResolveCamera();
            CurrentPlayer.AddComponent<MobileThirdPersonController>().Configure(camera.transform, scale);
            var presenceSync = GetComponent<CharacterPresenceSyncController>();
            if (presenceSync == null) presenceSync = gameObject.AddComponent<CharacterPresenceSyncController>();
            presenceSync.StartSync(apiClient, character, city.cityId, CurrentPlayer.transform, sceneBuilder.transform, scale,
                new Vector2(city.boundsMeters.width, city.boundsMeters.height));
        }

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
