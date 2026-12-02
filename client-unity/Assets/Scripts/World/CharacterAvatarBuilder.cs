using System.Collections.Generic;
using UnityEngine;

namespace Santa.Client.World
{
    // Procedural low-poly placeholder avatar. Production meshes/rigs can replace this builder
    // without changing the persisted appearance contract.
    public sealed class CharacterAvatarBuilder : MonoBehaviour
    {
        private readonly List<Material> ownedMaterials = new List<Material>();

        public Transform BodyPivot { get; private set; }
        public Transform LeftArmPivot { get; private set; }
        public Transform RightArmPivot { get; private set; }
        public Transform LeftLegPivot { get; private set; }
        public Transform RightLegPivot { get; private set; }

        public void Build(CharacterAppearance appearance, float metersToUnityUnits)
        {
            appearance = appearance ?? CharacterAppearance.CreateDefault();
            var scale = Mathf.Max(0.001f, metersToUnityUnits);
            var skin = CreateMaterial(SkinColor(appearance.skinTone));
            var hair = CreateMaterial(HairColor(appearance.hairColor));
            var eyes = CreateMaterial(EyeColor(appearance.eyeColor));
            var eyeWhite = CreateMaterial(new Color(0.96f, 0.94f, 0.88f));
            var dark = CreateMaterial(new Color(0.12f, 0.09f, 0.08f));
            var top = CreateMaterial(ClothingColor(appearance.topColor));
            var bottom = CreateMaterial(BottomColor(appearance.bottomColor));
            var shoe = CreateMaterial(new Color(0.12f, 0.12f, 0.14f));

            var female = appearance.gender == "female";
            var shoulderWidth = female ? 0.43f : 0.51f;
            var hipWidth = female ? 0.46f : 0.40f;
            var torsoLength = appearance.topStyle == "tunic" ? 0.72f : 0.60f;
            BodyPivot = CreateBone("BodyPivot", Vector3.zero, scale);
            AddPart(PrimitiveType.Capsule, "Neck", new Vector3(0f, 1.39f, 0f), new Vector3(0.13f, 0.12f, 0.13f), skin, scale);
            AddPart(PrimitiveType.Cube, "Torso", new Vector3(0f, 1.08f, 0f), new Vector3(shoulderWidth, torsoLength, 0.29f), top, scale, BodyPivot);
            AddPart(PrimitiveType.Cube, "Pelvis", new Vector3(0f, 0.69f, 0f), new Vector3(hipWidth, 0.27f, 0.28f), bottom, scale, BodyPivot);

            var legOffset = female ? 0.125f : 0.115f;
            LeftLegPivot = CreateBone("LeftLegPivot", new Vector3(-legOffset, 0.68f, 0f), scale);
            RightLegPivot = CreateBone("RightLegPivot", new Vector3(legOffset, 0.68f, 0f), scale);
            AddPart(PrimitiveType.Capsule, "LeftLeg", new Vector3(0f, -0.32f, 0f), new Vector3(0.16f, 0.34f, 0.16f), bottom, scale, LeftLegPivot);
            AddPart(PrimitiveType.Capsule, "RightLeg", new Vector3(0f, -0.32f, 0f), new Vector3(0.16f, 0.34f, 0.16f), bottom, scale, RightLegPivot);
            AddPart(PrimitiveType.Cube, "LeftShoe", new Vector3(0f, -0.60f, 0.045f), new Vector3(0.18f, 0.12f, 0.30f), shoe, scale, LeftLegPivot);
            AddPart(PrimitiveType.Cube, "RightShoe", new Vector3(0f, -0.60f, 0.045f), new Vector3(0.18f, 0.12f, 0.30f), shoe, scale, RightLegPivot);

            LeftArmPivot = CreateBone("LeftArmPivot", new Vector3(-shoulderWidth * 0.67f, 1.30f, 0f), scale);
            RightArmPivot = CreateBone("RightArmPivot", new Vector3(shoulderWidth * 0.67f, 1.30f, 0f), scale);
            AddPart(PrimitiveType.Capsule, "LeftArm", new Vector3(0f, -0.26f, 0f), new Vector3(0.13f, 0.31f, 0.13f), skin, scale, LeftArmPivot);
            AddPart(PrimitiveType.Capsule, "RightArm", new Vector3(0f, -0.26f, 0f), new Vector3(0.13f, 0.31f, 0.13f), skin, scale, RightArmPivot);
            AddPart(PrimitiveType.Sphere, "LeftHand", new Vector3(0f, -0.61f, 0f), new Vector3(0.14f, 0.14f, 0.14f), skin, scale, LeftArmPivot);
            AddPart(PrimitiveType.Sphere, "RightHand", new Vector3(0f, -0.61f, 0f), new Vector3(0.14f, 0.14f, 0.14f), skin, scale, RightArmPivot);

            AddPart(PrimitiveType.Sphere, "Head", new Vector3(0f, 1.61f, 0f), FaceScale(appearance.faceShape), skin, scale);
            BuildHair(appearance.hairStyle, hair, scale);
            BuildFace(appearance, eyes, eyeWhite, hair, dark, scale);
            if (appearance.topStyle == "jacket")
            {
                AddPart(PrimitiveType.Cube, "LeftJacketLapel", new Vector3(-0.105f, 1.28f, 0.153f), new Vector3(0.10f, 0.23f, 0.035f), eyeWhite, scale);
                AddPart(PrimitiveType.Cube, "RightJacketLapel", new Vector3(0.105f, 1.28f, 0.153f), new Vector3(0.10f, 0.23f, 0.035f), eyeWhite, scale);
            }
            if (appearance.bottomStyle == "skirt")
                AddPart(PrimitiveType.Cylinder, "Skirt", new Vector3(0f, 0.57f, 0f), new Vector3(0.50f, 0.20f, 0.34f), bottom, scale);
            if (appearance.accessory == "headband")
                AddPart(PrimitiveType.Cube, "Headband", new Vector3(0f, 1.76f, 0.015f), new Vector3(0.31f, 0.045f, 0.29f), top, scale);
            if (appearance.accessory == "glasses")
            {
                AddPart(PrimitiveType.Cube, "LeftGlasses", new Vector3(-0.075f, 1.63f, 0.151f), new Vector3(0.105f, 0.075f, 0.025f), dark, scale);
                AddPart(PrimitiveType.Cube, "RightGlasses", new Vector3(0.075f, 1.63f, 0.151f), new Vector3(0.105f, 0.075f, 0.025f), dark, scale);
                AddPart(PrimitiveType.Cube, "GlassesBridge", new Vector3(0f, 1.63f, 0.164f), new Vector3(0.055f, 0.018f, 0.018f), dark, scale);
            }
        }

        private void BuildHair(string style, Material material, float scale)
        {
            var capHeight = style == "shaved" ? 0.075f : 0.15f;
            AddPart(PrimitiveType.Sphere, "HairCap", new Vector3(0f, 1.77f, -0.005f), new Vector3(0.32f, capHeight, 0.30f), material, scale);
            if (style == "long" || style == "wavy")
            {
                AddPart(PrimitiveType.Capsule, "LeftLongHair", new Vector3(-0.145f, 1.56f, -0.055f), new Vector3(0.10f, 0.26f, 0.12f), material, scale);
                AddPart(PrimitiveType.Capsule, "RightLongHair", new Vector3(0.145f, 1.56f, -0.055f), new Vector3(0.10f, 0.26f, 0.12f), material, scale);
                if (style == "wavy")
                {
                    AddPart(PrimitiveType.Sphere, "LeftWave", new Vector3(-0.19f, 1.66f, -0.03f), new Vector3(0.11f, 0.13f, 0.12f), material, scale);
                    AddPart(PrimitiveType.Sphere, "RightWave", new Vector3(0.19f, 1.66f, -0.03f), new Vector3(0.11f, 0.13f, 0.12f), material, scale);
                }
            }
            else if (style == "ponytail")
                AddPart(PrimitiveType.Capsule, "Ponytail", new Vector3(0f, 1.51f, -0.19f), new Vector3(0.10f, 0.25f, 0.10f), material, scale);
            else if (style == "bun")
                AddPart(PrimitiveType.Sphere, "HairBun", new Vector3(0f, 1.84f, -0.18f), new Vector3(0.15f, 0.15f, 0.15f), material, scale);
            else if (style == "short")
                AddPart(PrimitiveType.Cube, "FrontHair", new Vector3(0f, 1.72f, 0.13f), new Vector3(0.30f, 0.09f, 0.08f), material, scale);
        }

        private void BuildFace(CharacterAppearance appearance, Material iris, Material white, Material brows, Material mouth, float scale)
        {
            var eyeWidth = appearance.eyeShape == "round" ? 0.040f : 0.050f;
            var eyeHeight = appearance.eyeShape == "narrow" ? 0.022f : appearance.eyeShape == "round" ? 0.040f : 0.030f;
            foreach (var side in new[] { -1f, 1f })
            {
                AddPart(PrimitiveType.Sphere, side < 0 ? "LeftEyeWhite" : "RightEyeWhite", new Vector3(side * 0.075f, 1.64f, 0.128f), new Vector3(eyeWidth, eyeHeight, 0.026f), white, scale);
                AddPart(PrimitiveType.Sphere, side < 0 ? "LeftIris" : "RightIris", new Vector3(side * 0.075f, 1.64f, 0.151f), new Vector3(0.022f, 0.024f, 0.012f), iris, scale);
                var browY = appearance.browShape == "arched" ? 1.705f : 1.69f;
                var browHeight = appearance.browShape == "straight" ? 0.018f : 0.025f;
                AddPart(PrimitiveType.Cube, side < 0 ? "LeftBrow" : "RightBrow", new Vector3(side * 0.075f, browY, 0.13f), new Vector3(0.075f, browHeight, 0.018f), brows, scale);
            }
            var mouthWidth = appearance.mouthShape == "wide" ? 0.10f : 0.065f;
            var mouthHeight = appearance.mouthShape == "smile" ? 0.018f : 0.012f;
            AddPart(PrimitiveType.Cube, "Mouth", new Vector3(0f, 1.515f, 0.145f), new Vector3(mouthWidth, mouthHeight, 0.014f), mouth, scale);
        }

        private Material CreateMaterial(Color color)
        {
            var shader = Shader.Find("Universal Render Pipeline/Lit") ?? Shader.Find("Standard") ?? Shader.Find("Unlit/Color");
            if (shader == null) return null;
            var material = new Material(shader) { color = color };
            ownedMaterials.Add(material);
            return material;
        }

        private Transform CreateBone(string boneName, Vector3 positionMeters, float scale)
        {
            var bone = new GameObject(boneName);
            bone.transform.SetParent(transform, false);
            bone.transform.localPosition = positionMeters * scale;
            return bone.transform;
        }

        private void AddPart(PrimitiveType type, string partName, Vector3 positionMeters, Vector3 dimensionsMeters, Material material, float scale, Transform parent = null)
        {
            var part = GameObject.CreatePrimitive(type);
            part.name = partName;
            part.transform.SetParent(parent != null ? parent : transform, false);
            part.transform.localPosition = positionMeters * scale;
            part.transform.localScale = dimensionsMeters * scale;
            var collider = part.GetComponent<Collider>();
            if (collider != null) Destroy(collider);
            var renderer = part.GetComponent<Renderer>();
            if (renderer != null && material != null) renderer.sharedMaterial = material;
        }

        private static Vector3 FaceScale(string shape)
        {
            switch (shape)
            {
                case "round": return new Vector3(0.33f, 0.34f, 0.30f);
                case "square": return new Vector3(0.32f, 0.35f, 0.29f);
                case "heart": return new Vector3(0.30f, 0.36f, 0.28f);
                default: return new Vector3(0.30f, 0.36f, 0.28f);
            }
        }

        private static Color SkinColor(string value)
        {
            switch (value)
            {
                case "light": return new Color(0.96f, 0.82f, 0.70f);
                case "fair": return new Color(0.91f, 0.72f, 0.59f);
                case "tan": return new Color(0.68f, 0.43f, 0.29f);
                case "dark": return new Color(0.34f, 0.21f, 0.16f);
                default: return new Color(0.80f, 0.60f, 0.46f);
            }
        }

        private static Color HairColor(string value)
        {
            switch (value)
            {
                case "dark_brown": return new Color(0.20f, 0.12f, 0.08f);
                case "brown": return new Color(0.34f, 0.19f, 0.10f);
                case "auburn": return new Color(0.48f, 0.18f, 0.10f);
                case "blonde": return new Color(0.84f, 0.67f, 0.31f);
                case "gray": return new Color(0.53f, 0.53f, 0.54f);
                default: return new Color(0.07f, 0.06f, 0.055f);
            }
        }

        private static Color EyeColor(string value)
        {
            switch (value)
            {
                case "blue": return new Color(0.12f, 0.36f, 0.72f);
                case "green": return new Color(0.16f, 0.48f, 0.28f);
                case "gray": return new Color(0.42f, 0.46f, 0.50f);
                case "hazel": return new Color(0.48f, 0.32f, 0.15f);
                default: return new Color(0.22f, 0.12f, 0.06f);
            }
        }

        private static Color ClothingColor(string value)
        {
            switch (value)
            {
                case "red": return new Color(0.62f, 0.12f, 0.14f);
                case "green": return new Color(0.12f, 0.40f, 0.22f);
                case "black": return new Color(0.10f, 0.11f, 0.13f);
                case "white": return new Color(0.88f, 0.86f, 0.81f);
                case "brown": return new Color(0.38f, 0.22f, 0.12f);
                case "yellow": return new Color(0.72f, 0.56f, 0.12f);
                default: return new Color(0.12f, 0.28f, 0.62f);
            }
        }

        private static Color BottomColor(string value)
        {
            switch (value)
            {
                case "black": return new Color(0.08f, 0.08f, 0.09f);
                case "navy": return new Color(0.08f, 0.14f, 0.28f);
                case "brown": return new Color(0.30f, 0.18f, 0.10f);
                case "gray": return new Color(0.38f, 0.39f, 0.40f);
                case "khaki": return new Color(0.55f, 0.48f, 0.31f);
                default: return new Color(0.22f, 0.23f, 0.25f);
            }
        }

        private void OnDestroy()
        {
            foreach (var material in ownedMaterials)
                if (material != null) Destroy(material);
            ownedMaterials.Clear();
        }
    }
}