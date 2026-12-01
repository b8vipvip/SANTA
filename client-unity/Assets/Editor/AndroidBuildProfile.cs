#if UNITY_EDITOR
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.Build;
using UnityEditor.Build.Reporting;
using UnityEngine;
using UnityEngine.Rendering;

namespace Santa.Client.Editor
{
    public static class AndroidBuildProfile
    {
        [MenuItem("SANTA/Apply Android Release Settings")]
        public static void ApplySettings()
        {
            PlayerSettings.SetApplicationIdentifier(NamedBuildTarget.Android, "com.santa.parallelworld");
            PlayerSettings.SetScriptingBackend(NamedBuildTarget.Android, ScriptingImplementation.IL2CPP);
            PlayerSettings.Android.targetArchitectures = AndroidArchitecture.ARM64;
            PlayerSettings.Android.minSdkVersion = AndroidSdkVersions.AndroidApiLevel29;
            PlayerSettings.Android.targetSdkVersion = AndroidSdkVersions.AndroidApiLevel36;
            PlayerSettings.defaultInterfaceOrientation = UIOrientation.LandscapeLeft;
            PlayerSettings.SetUseDefaultGraphicsAPIs(BuildTarget.Android, false);
            PlayerSettings.SetGraphicsAPIs(BuildTarget.Android, new[]
            {
                GraphicsDeviceType.Vulkan,
                GraphicsDeviceType.OpenGLES3
            });
            EditorUserBuildSettings.buildAppBundle = true;
            Debug.Log("Applied SANTA Android profile: API 36, min API 29, IL2CPP, ARM64, Vulkan with OpenGL ES 3 fallback.");
        }

        [MenuItem("SANTA/Build Android App Bundle")]
        public static void BuildAndroidAppBundle()
        {
            ApplySettings();
            CityBlockoutSceneGenerator.Generate();
            var scenes = EditorBuildSettings.scenes.Where(x => x.enabled).Select(x => x.path).ToArray();
            if (scenes.Length != 5)
            {
                Debug.LogError("Expected five generated city scenes before building.");
                return;
            }

            Directory.CreateDirectory("Builds/Android");
            var options = new BuildPlayerOptions
            {
                scenes = scenes,
                locationPathName = "Builds/Android/SANTA.aab",
                target = BuildTarget.Android,
                targetGroup = BuildTargetGroup.Android,
                options = BuildOptions.None
            };
            BuildReport report = BuildPipeline.BuildPlayer(options);
            if (report.summary.result != BuildResult.Succeeded)
                Debug.LogError("SANTA Android build failed: " + report.summary.result + ", errors=" + report.summary.totalErrors);
            else
                Debug.Log("SANTA Android App Bundle built: " + report.summary.totalSize + " bytes");
        }
    }
}
#endif
