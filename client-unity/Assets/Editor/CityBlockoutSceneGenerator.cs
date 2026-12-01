#if UNITY_EDITOR
using System.Collections.Generic;
using Santa.Client.Bootstrap;
using Santa.Client.World;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;

namespace Santa.Client.Editor
{
    public static class CityBlockoutSceneGenerator
    {
        [MenuItem("SANTA/Generate Five City Greybox Scenes")]
        public static void Generate()
        {
            var data = Resources.Load<TextAsset>("WorldData/city-blockouts");
            if (data == null) { Debug.LogError("Missing Resources/WorldData/city-blockouts.json"); return; }
            var file = JsonUtility.FromJson<CityBlockoutFile>(data.text);
            if (file?.blockouts == null || file.blockouts.Length != 5)
            {
                Debug.LogError("Expected exactly five playable city blockouts.");
                return;
            }

            if (!AssetDatabase.IsValidFolder("Assets/Scenes")) AssetDatabase.CreateFolder("Assets", "Scenes");
            if (!AssetDatabase.IsValidFolder("Assets/Scenes/CityBlockouts")) AssetDatabase.CreateFolder("Assets/Scenes", "CityBlockouts");

            var buildScenes = new List<EditorBuildSettingsScene>();
            foreach (var city in file.blockouts)
            {
                var scene = EditorSceneManager.NewScene(NewSceneSetup.DefaultGameObjects, NewSceneMode.Single);
                var camera = Camera.main;
                if (camera != null)
                {
                    camera.transform.position = new Vector3(100f, 150f, -95f);
                    camera.transform.rotation = Quaternion.Euler(55f, 0f, 0f);
                    camera.fieldOfView = 60f;
                }
                var builderObject = new GameObject("SANTA_RuntimeBootstrap");
                builderObject.AddComponent<SantaAndroidBootstrap>();
                var builder = builderObject.AddComponent<CityBlockoutSceneBuilder>();
                var serialized = new SerializedObject(builder);
                serialized.FindProperty("cityId").stringValue = city.cityId;
                serialized.FindProperty("cityBlockouts").objectReferenceValue = data;
                serialized.ApplyModifiedPropertiesWithoutUndo();
                var scenePath = "Assets/Scenes/CityBlockouts/" + city.cityId + ".unity";
                EditorSceneManager.SaveScene(scene, scenePath);
                buildScenes.Add(new EditorBuildSettingsScene(scenePath, true));
            }
            EditorBuildSettings.scenes = buildScenes.ToArray();
            AssetDatabase.SaveAssets();
            AssetDatabase.Refresh();
            Debug.Log("Generated five city greybox scenes. Open one and press Play.");
        }
    }
}
#endif
