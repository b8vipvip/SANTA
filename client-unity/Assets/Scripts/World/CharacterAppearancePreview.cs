using UnityEngine;

namespace Santa.Client.World
{
    public sealed class CharacterAppearancePreview : MonoBehaviour
    {
        private const int PreviewLayer = 31;
        [SerializeField] private int textureSize = 384;
        private Camera previewCamera;
        private RenderTexture previewTexture;
        private GameObject previewAvatar;
        private string currentAppearanceKey;

        public Texture PreviewTexture => previewTexture;

        public void SetVisible(bool visible)
        {
            if (previewCamera != null) previewCamera.enabled = visible;
        }

        public void SetAppearance(CharacterAppearance appearance)
        {
            appearance = appearance ?? CharacterAppearance.CreateDefault();
            var key = AppearanceKey(appearance);
            EnsureCamera();
            SetVisible(true);
            if (previewAvatar != null && key == currentAppearanceKey) return;

            if (previewAvatar != null)
            {
                if (Application.isPlaying) Destroy(previewAvatar);
                else DestroyImmediate(previewAvatar);
            }

            previewAvatar = new GameObject("SANTA_AppearancePreviewAvatar");
            previewAvatar.transform.position = Vector3.zero;
            previewAvatar.AddComponent<CharacterAvatarBuilder>().Build(appearance, 1f);
            SetLayerRecursively(previewAvatar.transform, PreviewLayer);
            currentAppearanceKey = key;
        }

        private void EnsureCamera()
        {
            if (previewCamera != null) return;
            var cameraObject = new GameObject("SANTA_AppearancePreviewCamera");
            cameraObject.transform.position = new Vector3(0f, 1.05f, 3.5f);
            cameraObject.transform.LookAt(new Vector3(0f, 0.95f, 0f));
            previewCamera = cameraObject.AddComponent<Camera>();
            previewCamera.clearFlags = CameraClearFlags.SolidColor;
            previewCamera.backgroundColor = new Color(0.075f, 0.085f, 0.11f, 1f);
            previewCamera.fieldOfView = 34f;
            previewCamera.nearClipPlane = 0.05f;
            previewCamera.farClipPlane = 10f;
            previewCamera.cullingMask = 1 << PreviewLayer;
            previewTexture = new RenderTexture(Mathf.Clamp(textureSize, 128, 1024), Mathf.Clamp(textureSize, 128, 1024), 16, RenderTextureFormat.ARGB32);
            previewTexture.name = "SANTA_CharacterAppearancePreview";
            previewTexture.antiAliasing = 2;
            previewTexture.Create();
            previewCamera.targetTexture = previewTexture;
        }

        private static void SetLayerRecursively(Transform node, int layer)
        {
            node.gameObject.layer = layer;
            for (var i = 0; i < node.childCount; i++) SetLayerRecursively(node.GetChild(i), layer);
        }

        private static string AppearanceKey(CharacterAppearance appearance)
        {
            return string.Join("|", new[]
            {
                appearance.gender, appearance.skinTone, appearance.faceShape, appearance.eyeShape, appearance.eyeColor,
                appearance.hairStyle, appearance.hairColor, appearance.browShape, appearance.mouthShape,
                appearance.topStyle, appearance.topColor, appearance.bottomStyle, appearance.bottomColor, appearance.accessory
            });
        }

        private void OnDestroy()
        {
            if (previewCamera != null)
            {
                if (Application.isPlaying) Destroy(previewCamera.gameObject);
                else DestroyImmediate(previewCamera.gameObject);
            }
            if (previewTexture != null)
            {
                previewTexture.Release();
                if (Application.isPlaying) Destroy(previewTexture);
                else DestroyImmediate(previewTexture);
            }
            if (previewAvatar != null)
            {
                if (Application.isPlaying) Destroy(previewAvatar);
                else DestroyImmediate(previewAvatar);
            }
        }
    }
}