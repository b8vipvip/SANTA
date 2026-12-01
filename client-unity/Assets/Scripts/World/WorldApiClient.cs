using System;
using System.Collections;
using System.Text;
using UnityEngine;
using UnityEngine.Networking;

namespace Santa.Client.World
{
    public sealed class WorldApiClient : MonoBehaviour
    {
        [SerializeField] private string baseUrl = "http://10.0.2.2:8080";
        [SerializeField] private string worldId = "santa-world-v1";
        [SerializeField] private int timeoutSeconds = 15;

        public void GetBirthplaces(Action<BirthplaceOption[]> onSuccess, Action<string> onError)
        {
            StartCoroutine(GetJson("/v1/worlds/" + worldId + "/birthplaces", json =>
            {
                try
                {
                    var response = JsonUtility.FromJson<BirthplaceCatalogResponse>(json);
                    onSuccess?.Invoke(response != null && response.items != null ? response.items : Array.Empty<BirthplaceOption>());
                }
                catch (Exception exception) { onError?.Invoke("Birthplace catalog parse failed: " + exception.Message); }
            }, onError));
        }

        public void GetCityBlockout(string cityId, Action<CityBlockout> onSuccess, Action<string> onError)
        {
            StartCoroutine(GetJson("/v1/worlds/" + worldId + "/cities/" + UnityWebRequest.EscapeURL(cityId) + "/blockout", json =>
            {
                try { onSuccess?.Invoke(JsonUtility.FromJson<CityBlockout>(json)); }
                catch (Exception exception) { onError?.Invoke("City blockout parse failed: " + exception.Message); }
            }, onError));
        }

        public void PreviewCharacter(CharacterCreateRequest payload, Action<CharacterEnvelope> onSuccess, Action<string> onError)
        {
            StartCoroutine(PostJson("/v1/characters/preview", JsonUtility.ToJson(payload), null, json =>
            {
                try { onSuccess?.Invoke(JsonUtility.FromJson<CharacterEnvelope>(json)); }
                catch (Exception exception) { onError?.Invoke("Character preview parse failed: " + exception.Message); }
            }, onError));
        }

        public void CreateCharacter(CharacterCreateRequest payload, string idempotencyKey,
            Action<CharacterEnvelope> onSuccess, Action<string> onError)
        {
            StartCoroutine(PostJson("/v1/characters", JsonUtility.ToJson(payload), idempotencyKey, json =>
            {
                try { onSuccess?.Invoke(JsonUtility.FromJson<CharacterEnvelope>(json)); }
                catch (Exception exception) { onError?.Invoke("Character create parse failed: " + exception.Message); }
            }, onError));
        }

        private IEnumerator GetJson(string path, Action<string> onSuccess, Action<string> onError)
        {
            using (var request = UnityWebRequest.Get(baseUrl.TrimEnd('/') + path))
            {
                request.timeout = timeoutSeconds;
                yield return request.SendWebRequest();
                if (request.result != UnityWebRequest.Result.Success)
                {
                    onError?.Invoke(request.error + " (" + request.responseCode + ")");
                    yield break;
                }
                onSuccess?.Invoke(request.downloadHandler.text);
            }
        }

        private IEnumerator PostJson(string path, string json, string idempotencyKey,
            Action<string> onSuccess, Action<string> onError)
        {
            using (var request = new UnityWebRequest(baseUrl.TrimEnd('/') + path, "POST"))
            {
                request.uploadHandler = new UploadHandlerRaw(Encoding.UTF8.GetBytes(json));
                request.downloadHandler = new DownloadHandlerBuffer();
                request.timeout = timeoutSeconds;
                request.SetRequestHeader("Content-Type", "application/json");
                if (!string.IsNullOrWhiteSpace(idempotencyKey))
                    request.SetRequestHeader("Idempotency-Key", idempotencyKey);
                yield return request.SendWebRequest();
                if (request.result != UnityWebRequest.Result.Success)
                {
                    onError?.Invoke(request.error + " (" + request.responseCode + "): " + request.downloadHandler.text);
                    yield break;
                }
                onSuccess?.Invoke(request.downloadHandler.text);
            }
        }
    }
}
