using System.Collections.Generic;
using UnityEngine;

namespace Santa.Client.World
{
    public sealed class SinglePlayerNpcDirector : MonoBehaviour
    {
        private readonly Dictionary<string, GameObject> actors = new Dictionary<string, GameObject>();
        private SinglePlayerWorldState worldState;
        private string activeCityId;
        private Transform mapRoot;
        private float metersToUnits = 1f;

        public void Configure(SinglePlayerWorldState state, string cityId, Transform root, float scale)
        {
            Clear();
            worldState = state;
            activeCityId = cityId;
            mapRoot = root;
            metersToUnits = Mathf.Max(0.001f, scale);
            if (worldState == null || worldState.npcs == null || mapRoot == null) return;
            foreach (var npc in worldState.npcs)
            {
                if (npc == null || npc.cityId != activeCityId) continue;
                var actor = new GameObject("SANTA_NPC_" + npc.npcId);
                actor.transform.SetParent(mapRoot, false);
                actor.transform.position = ToWorldPosition(npc.x, npc.z);
                var avatar = actor.AddComponent<CharacterAvatarBuilder>();
                avatar.Build(CreateAppearance(npc), metersToUnits);
                actor.AddComponent<CharacterProceduralAnimator>().Configure(avatar);
                actors[npc.npcId] = actor;
            }
        }

        public void RefreshSimulationState(SinglePlayerWorldState state)
        {
            if (state != null) worldState = state;
        }

        private void Update()
        {
            if (worldState == null || mapRoot == null) return;
            foreach (var npc in worldState.npcs)
            {
                if (npc == null || npc.cityId != activeCityId || !actors.TryGetValue(npc.npcId, out var actor) || actor == null) continue;
                var target = ToWorldPosition(npc.x, npc.z);
                var previous = actor.transform.position;
                actor.transform.position = Vector3.MoveTowards(previous, target, 0.65f * metersToUnits * Time.deltaTime);
                var direction = target - previous;
                direction.y = 0f;
                if (direction.sqrMagnitude > 0.0025f) actor.transform.rotation = Quaternion.Slerp(actor.transform.rotation, Quaternion.LookRotation(direction), Time.deltaTime * 2f);
            }
        }

        private Vector3 ToWorldPosition(float x, float z)
        {
            return mapRoot.TransformPoint(new Vector3(x * metersToUnits, 0.08f, z * metersToUnits));
        }

        private static CharacterAppearance CreateAppearance(SinglePlayerNpcState npc)
        {
            var index = StableHash(npc.npcId);
            var appearance = CharacterAppearance.CreateDefault();
            appearance.gender = index % 2 == 0 ? "female" : "male";
            appearance.skinTone = index % 3 == 0 ? "light" : index % 3 == 1 ? "medium" : "dark";
            appearance.hairStyle = index % 4 == 0 ? "long" : index % 4 == 1 ? "short" : index % 4 == 2 ? "wavy" : "ponytail";
            appearance.hairColor = index % 3 == 0 ? "black" : index % 3 == 1 ? "brown" : "auburn";
            appearance.topColor = index % 4 == 0 ? "red" : index % 4 == 1 ? "green" : index % 4 == 2 ? "white" : "blue";
            appearance.bottomColor = index % 3 == 0 ? "navy" : index % 3 == 1 ? "black" : "khaki";
            appearance.accessory = index % 7 == 0 ? "glasses" : "none";
            return appearance;
        }

        private static int StableHash(string value)
        {
            unchecked
            {
                var hash = 17;
                foreach (var character in value ?? string.Empty) hash = hash * 31 + character;
                return hash & 0x7fffffff;
            }
        }

        public void Clear()
        {
            foreach (var actor in actors.Values)
                if (actor != null)
                {
                    if (Application.isPlaying) Destroy(actor);
                    else DestroyImmediate(actor);
                }
            actors.Clear();
            worldState = null;
            activeCityId = null;
            mapRoot = null;
        }

        private void OnDestroy() { Clear(); }
    }
}