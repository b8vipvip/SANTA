using System.Linq;
using UnityEngine;

namespace Santa.Client.World
{
    public sealed class CityBlockoutSceneBuilder : MonoBehaviour
    {
        [SerializeField] private TextAsset cityBlockouts;
        [SerializeField] private string cityId = "city_guangfu";
        [SerializeField] private bool buildOnStart = true;
        [SerializeField] private float metersToUnityUnits = 0.1f;

        private Material roadMaterial, groundMaterial, commercialMaterial, residentialMaterial, industrialMaterial, poiMaterial;

        private void Start() { if (buildOnStart) Build(); }

        [ContextMenu("Build City Greybox")]
        public void Build()
        {
            if (cityBlockouts == null) cityBlockouts = Resources.Load<TextAsset>("WorldData/city-blockouts");
            if (cityBlockouts == null) { Debug.LogError("Missing Resources/WorldData/city-blockouts.json"); return; }

            var file = JsonUtility.FromJson<CityBlockoutFile>(cityBlockouts.text);
            var city = file?.blockouts?.FirstOrDefault(item => item.cityId == cityId);
            if (city == null) { Debug.LogError("City blockout not found: " + cityId); return; }

            var existing = transform.Find("GeneratedBlockout");
            if (existing != null)
            {
                if (Application.isPlaying) Destroy(existing.gameObject);
                else DestroyImmediate(existing.gameObject);
            }

            CreateMaterials();
            var root = new GameObject("GeneratedBlockout");
            root.transform.SetParent(transform, false);
            BuildGround(root.transform, city);
            foreach (var road in city.roads) BuildRoad(root.transform, road);
            foreach (var parcel in city.parcels) BuildParcel(root.transform, parcel);
            foreach (var poi in city.pois) BuildPoi(root.transform, poi);

            Debug.Log("[SANTA] Built " + city.cityName + " greybox; roadNodes=" + city.roadNodes.Length +
                "; roadSegments=" + city.roads.Length + "; parcels=" + city.parcels.Length +
                "; POIs=" + city.pois.Length + ". Procedural blockout only.");
        }

        private void CreateMaterials()
        {
            var shader = Shader.Find("Universal Render Pipeline/Lit") ?? Shader.Find("Standard");
            roadMaterial = MakeMaterial(shader, new Color(0.13f, 0.15f, 0.17f));
            groundMaterial = MakeMaterial(shader, new Color(0.22f, 0.34f, 0.23f));
            commercialMaterial = MakeMaterial(shader, new Color(0.42f, 0.55f, 0.72f));
            residentialMaterial = MakeMaterial(shader, new Color(0.72f, 0.67f, 0.52f));
            industrialMaterial = MakeMaterial(shader, new Color(0.56f, 0.58f, 0.61f));
            poiMaterial = MakeMaterial(shader, new Color(0.88f, 0.72f, 0.22f));
        }

        private static Material MakeMaterial(Shader shader, Color color)
        {
            var material = new Material(shader);
            if (material.HasProperty("_BaseColor")) material.SetColor("_BaseColor", color);
            if (material.HasProperty("_Color")) material.SetColor("_Color", color);
            return material;
        }

        private void BuildGround(Transform parent, CityBlockout city)
        {
            var go = CreatePrimitive(PrimitiveType.Plane, "CityGround", parent, groundMaterial);
            go.transform.position = new Vector3(city.boundsMeters.width * metersToUnityUnits * 0.5f, -0.12f,
                city.boundsMeters.height * metersToUnityUnits * 0.5f);
            go.transform.localScale = new Vector3(city.boundsMeters.width / 10f * metersToUnityUnits, 1f,
                city.boundsMeters.height / 10f * metersToUnityUnits);
        }

        private void BuildRoad(Transform parent, CityRoad road)
        {
            var start = ToWorld(road.start);
            var end = ToWorld(road.end);
            var delta = end - start;
            var go = CreatePrimitive(PrimitiveType.Cube, road.roadId, parent, roadMaterial);
            go.transform.position = (start + end) * 0.5f;
            go.transform.rotation = Quaternion.LookRotation(delta.normalized, Vector3.up);
            go.transform.localScale = new Vector3(road.widthMeters * metersToUnityUnits, 0.12f, delta.magnitude);
        }

        private void BuildParcel(Transform parent, CityParcel parcel)
        {
            var heightMeters = Mathf.Max(2f, parcel.floors * 3f);
            var material = parcel.landUse == "residential" ? residentialMaterial :
                parcel.landUse == "employment" ? industrialMaterial : commercialMaterial;
            var go = CreatePrimitive(PrimitiveType.Cube, parcel.parcelId + "_" + parcel.buildingType, parent, material);
            go.transform.position = new Vector3(parcel.center[0] * metersToUnityUnits,
                heightMeters * metersToUnityUnits * 0.5f, parcel.center[1] * metersToUnityUnits);
            go.transform.localScale = new Vector3(parcel.footprintMeters[0] * metersToUnityUnits,
                heightMeters * metersToUnityUnits, parcel.footprintMeters[1] * metersToUnityUnits);
        }

        private void BuildPoi(Transform parent, CityPoi poi)
        {
            var go = CreatePrimitive(PrimitiveType.Cylinder, poi.poiId + "_" + poi.poiType, parent, poiMaterial);
            go.transform.position = new Vector3(poi.position[0] * metersToUnityUnits, 0.8f, poi.position[1] * metersToUnityUnits);
            go.transform.localScale = new Vector3(2.8f, 0.8f, 2.8f);
        }

        private Vector3 ToWorld(float[] point) => new Vector3(point[0] * metersToUnityUnits, 0.02f, point[1] * metersToUnityUnits);

        private static GameObject CreatePrimitive(PrimitiveType type, string objectName, Transform parent, Material material)
        {
            var go = GameObject.CreatePrimitive(type);
            go.name = objectName;
            go.transform.SetParent(parent, false);
            var collider = go.GetComponent<Collider>();
            if (collider != null)
            {
                if (Application.isPlaying) UnityEngine.Object.Destroy(collider);
                else UnityEngine.Object.DestroyImmediate(collider);
            }
            var renderer = go.GetComponent<Renderer>();
            if (renderer != null) renderer.sharedMaterial = material;
            return go;
        }

        private void OnDestroy()
        {
            DestroyMaterial(roadMaterial); DestroyMaterial(groundMaterial); DestroyMaterial(commercialMaterial);
            DestroyMaterial(residentialMaterial); DestroyMaterial(industrialMaterial); DestroyMaterial(poiMaterial);
        }

        private static void DestroyMaterial(Material material)
        {
            if (material == null) return;
            if (Application.isPlaying) UnityEngine.Object.Destroy(material);
            else UnityEngine.Object.DestroyImmediate(material);
        }
    }
}
