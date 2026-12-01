using UnityEngine;

namespace Santa.Client.Bootstrap
{
    public sealed class SantaAndroidBootstrap : MonoBehaviour
    {
        [SerializeField] private int lowMemoryFrameRate = 30;
        [SerializeField] private int highMemoryFrameRate = 60;

        private void Awake()
        {
            if (!Application.isEditor && Application.platform != RuntimePlatform.Android)
            {
                Debug.LogError("SANTA first-release client is Android-only.");
                enabled = false;
                return;
            }

            Screen.orientation = ScreenOrientation.LandscapeLeft;
            Screen.sleepTimeout = SleepTimeout.NeverSleep;
            QualitySettings.vSyncCount = 0;
            Application.targetFrameRate = SystemInfo.systemMemorySize >= 12000
                ? highMemoryFrameRate
                : lowMemoryFrameRate;

            Debug.Log(
                "[SANTA] Android bootstrap; device=" + SystemInfo.deviceModel +
                "; RAM_MB=" + SystemInfo.systemMemorySize +
                "; CPU=" + SystemInfo.processorType +
                "; CPU_cores=" + SystemInfo.processorCount +
                "; GPU=" + SystemInfo.graphicsDeviceName +
                "; GPU_memory_MB=" + SystemInfo.graphicsMemorySize +
                "; API=" + SystemInfo.graphicsDeviceType +
                "; target_fps=" + Application.targetFrameRate
            );
        }
    }
}
