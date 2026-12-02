using System;
using System.Collections;
using System.Collections.Generic;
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

        private const string SecureTokenStorageClass = "com.santa.client.SecureTokenStore";
        private string sessionToken;
        private bool refreshInProgress;
        private readonly List<Action<SessionSnapshot, string>> refreshWaiters = new List<Action<SessionSnapshot, string>>();
        public bool IsAuthenticated => !string.IsNullOrWhiteSpace(sessionToken);
        public string SessionExpiresAt { get; private set; }

        private void Awake()
        {
            sessionToken = LoadStoredSessionToken();
        }

        public void Register(string email, string password, Action<AccountSessionEnvelope> onSuccess, Action<string> onError)
        {
            var payload = new AccountCredentialsRequest { email = email, password = password };
            StartCoroutine(PostJson("/v1/auth/register", JsonUtility.ToJson(payload), null,
                json => CompleteAuthentication(json, onSuccess, onError), onError, false));
        }

        public void Login(string email, string password, Action<AccountSessionEnvelope> onSuccess, Action<string> onError)
        {
            var payload = new AccountCredentialsRequest { email = email, password = password };
            StartCoroutine(PostJson("/v1/auth/login", JsonUtility.ToJson(payload), null,
                json => CompleteAuthentication(json, onSuccess, onError), onError, false));
        }

        public void RefreshSession(Action<SessionSnapshot> onSuccess, Action<string> onError)
        {
            if (!IsAuthenticated) { onError?.Invoke("No active session to refresh."); return; }
            StartCoroutine(RefreshSessionRoutine(onSuccess, onError));
        }

        public void Logout(Action onSuccess, Action<string> onError)
        {
            if (!IsAuthenticated) { onSuccess?.Invoke(); return; }
            StartCoroutine(PostJson("/v1/auth/logout", "{}", null, _ =>
            {
                ClearSession();
                onSuccess?.Invoke();
            }, onError));
        }

        public void GetCurrentAccount(Action<AccountSnapshot> onSuccess, Action<string> onError)
        {
            StartCoroutine(GetJson("/v1/auth/me", json =>
            {
                try
                {
                    var response = JsonUtility.FromJson<AccountEnvelope>(json);
                    if (response == null || response.account == null) throw new InvalidOperationException("Account response is empty.");
                    onSuccess?.Invoke(response.account);
                }
                catch (Exception exception) { onError?.Invoke("Account response parse failed: " + exception.Message); }
            }, onError));
        }

        public void GetCharacters(Action<CharacterListResponse> onSuccess, Action<string> onError)
        {
            StartCoroutine(GetJson("/v1/characters?mode=multiplayer", json =>
            {
                try
                {
                    var response = JsonUtility.FromJson<CharacterListResponse>(json);
                    onSuccess?.Invoke(response ?? new CharacterListResponse());
                }
                catch (Exception exception) { onError?.Invoke("Character list parse failed: " + exception.Message); }
            }, onError));
        }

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

        public void UpdateCharacterAppearance(string characterId, CharacterAppearanceUpdateRequest payload, string idempotencyKey, Action<CharacterEnvelope> onSuccess, Action<string> onError)
        {
            if (!IsAuthenticated) { onError?.Invoke("Sign in before editing character appearance."); return; }
            var path = "/v1/characters/" + UnityWebRequest.EscapeURL(characterId) + "/appearance";
            StartCoroutine(PostJson(path, JsonUtility.ToJson(payload), idempotencyKey, json =>
            {
                try { onSuccess?.Invoke(JsonUtility.FromJson<CharacterEnvelope>(json)); }
                catch (Exception exception) { onError?.Invoke("Character appearance parse failed: " + exception.Message); }
            }, onError));
        }

        public void UpdateCharacterPresence(string characterId, CharacterPresenceRequest payload, Action<string> onSuccess, Action<string> onError)
        {
            if (!IsAuthenticated) { onError?.Invoke("Sign in before syncing character presence."); return; }
            var path = "/v1/characters/" + UnityWebRequest.EscapeURL(characterId) + "/presence";
            StartCoroutine(PostJson(path, JsonUtility.ToJson(payload), null, onSuccess, onError));
        }

        public void GetCityPresence(string cityId, string excludeCharacterId, Action<CharacterPresenceListResponse> onSuccess, Action<string> onError)
        {
            var path = "/v1/worlds/" + worldId + "/cities/" + UnityWebRequest.EscapeURL(cityId) + "/presence";
            if (!string.IsNullOrWhiteSpace(excludeCharacterId))
                path += "?excludeCharacterId=" + UnityWebRequest.EscapeURL(excludeCharacterId);
            StartCoroutine(GetJson(path, json =>
            {
                try
                {
                    var response = JsonUtility.FromJson<CharacterPresenceListResponse>(json);
                    onSuccess?.Invoke(response ?? new CharacterPresenceListResponse());
                }
                catch (Exception exception) { onError?.Invoke("City presence parse failed: " + exception.Message); }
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

        public void CreateCharacter(CharacterCreateRequest payload, string idempotencyKey, Action<CharacterEnvelope> onSuccess, Action<string> onError)
        {
            if (!IsAuthenticated) { onError?.Invoke("Sign in or register before creating a character."); return; }
            StartCoroutine(PostJson("/v1/characters", JsonUtility.ToJson(payload), idempotencyKey, json =>
            {
                try { onSuccess?.Invoke(JsonUtility.FromJson<CharacterEnvelope>(json)); }
                catch (Exception exception) { onError?.Invoke("Character create parse failed: " + exception.Message); }
            }, onError));
        }

        private void CompleteAuthentication(string json, Action<AccountSessionEnvelope> onSuccess, Action<string> onError)
        {
            try
            {
                var response = JsonUtility.FromJson<AccountSessionEnvelope>(json);
                if (response == null || response.session == null || string.IsNullOrWhiteSpace(response.session.token))
                    throw new InvalidOperationException("Authentication response did not contain a session token.");
                ApplySession(response.session);
                onSuccess?.Invoke(response);
            }
            catch (Exception exception) { onError?.Invoke("Authentication response parse failed: " + exception.Message); }
        }

        private void ApplySession(SessionSnapshot session)
        {
            sessionToken = session.token;
            SessionExpiresAt = session.expiresAt;
            SaveStoredSessionToken(sessionToken);
        }

        private void ClearSession()
        {
            sessionToken = null;
            SessionExpiresAt = null;
            DeleteStoredSessionToken();
        }

        private string LoadStoredSessionToken()
        {
#if UNITY_ANDROID && !UNITY_EDITOR
            try
            {
                using (var storage = new AndroidJavaClass(SecureTokenStorageClass))
                {
                    var token = storage.CallStatic<string>("load");
                    return string.IsNullOrWhiteSpace(token) ? null : token;
                }
            }
            catch (Exception exception) { Debug.LogWarning("[SANTA] Secure session load failed: " + exception.Message); }
#endif
            return null;
        }

        private void SaveStoredSessionToken(string token)
        {
#if UNITY_ANDROID && !UNITY_EDITOR
            try
            {
                using (var storage = new AndroidJavaClass(SecureTokenStorageClass))
                {
                    if (!storage.CallStatic<bool>("save", token))
                        Debug.LogWarning("[SANTA] Android Keystore did not persist the session token; it remains memory-only for this run.");
                }
            }
            catch (Exception exception) { Debug.LogWarning("[SANTA] Secure session save failed: " + exception.Message); }
#endif
        }

        private void DeleteStoredSessionToken()
        {
#if UNITY_ANDROID && !UNITY_EDITOR
            try
            {
                using (var storage = new AndroidJavaClass(SecureTokenStorageClass))
                    storage.CallStatic<bool>("clear");
            }
            catch (Exception exception) { Debug.LogWarning("[SANTA] Secure session clear failed: " + exception.Message); }
#endif
        }

        private IEnumerator RefreshSessionRoutine(Action<SessionSnapshot> onSuccess, Action<string> onError)
        {
            if (!IsAuthenticated) { onError?.Invoke("No active session to refresh."); yield break; }
            if (refreshInProgress)
            {
                var completed = false;
                SessionSnapshot sharedSession = null;
                string sharedError = null;
                refreshWaiters.Add((session, error) =>
                {
                    sharedSession = session;
                    sharedError = error;
                    completed = true;
                });
                while (!completed) yield return null;
                if (sharedSession != null) onSuccess?.Invoke(sharedSession);
                else onError?.Invoke(sharedError);
                yield break;
            }

            refreshInProgress = true;
            SessionSnapshot refreshedSession = null;
            string refreshError = null;
            using (var request = new UnityWebRequest(baseUrl.TrimEnd('/') + "/v1/auth/refresh", "POST"))
            {
                request.uploadHandler = new UploadHandlerRaw(Encoding.UTF8.GetBytes("{}"));
                request.downloadHandler = new DownloadHandlerBuffer();
                request.timeout = timeoutSeconds;
                request.SetRequestHeader("Content-Type", "application/json");
                request.SetRequestHeader("Authorization", "Bearer " + sessionToken);
                yield return request.SendWebRequest();
                if (request.result != UnityWebRequest.Result.Success)
                {
                    refreshError = request.error + " (" + request.responseCode + "): " + request.downloadHandler.text;
                    ClearSession();
                }
                else
                {
                    try
                    {
                        var response = JsonUtility.FromJson<SessionEnvelope>(request.downloadHandler.text);
                        if (response == null || response.session == null || string.IsNullOrWhiteSpace(response.session.token))
                            throw new InvalidOperationException("Refresh response did not contain a session token.");
                        ApplySession(response.session);
                        refreshedSession = response.session;
                    }
                    catch (Exception exception)
                    {
                        ClearSession();
                        refreshError = "Session refresh parse failed: " + exception.Message;
                    }
                }
            }
            CompleteRefresh(refreshedSession, refreshError);
            if (refreshedSession != null) onSuccess?.Invoke(refreshedSession);
            else onError?.Invoke(refreshError);
        }

        private void CompleteRefresh(SessionSnapshot session, string error)
        {
            refreshInProgress = false;
            var waiters = refreshWaiters.ToArray();
            refreshWaiters.Clear();
            foreach (var waiter in waiters) waiter?.Invoke(session, error);
        }

        private IEnumerator GetJson(string path, Action<string> onSuccess, Action<string> onError, bool allowRefresh = true)
        {
            using (var request = UnityWebRequest.Get(baseUrl.TrimEnd('/') + path))
            {
                request.timeout = timeoutSeconds;
                var tokenUsed = sessionToken;
                if (IsAuthenticated) request.SetRequestHeader("Authorization", "Bearer " + tokenUsed);
                yield return request.SendWebRequest();
                if (request.responseCode == 401 && allowRefresh && !string.IsNullOrWhiteSpace(tokenUsed) && IsAuthenticated)
                {
                    if (sessionToken != tokenUsed)
                    {
                        yield return GetJson(path, onSuccess, onError, false);
                        yield break;
                    }
                    var refreshed = false;
                    string refreshError = null;
                    yield return RefreshSessionRoutine(_ => refreshed = true, message => refreshError = message);
                    if (refreshed) { yield return GetJson(path, onSuccess, onError, false); yield break; }
                    onError?.Invoke("Session expired. Please sign in again. " + refreshError);
                    yield break;
                }
                if (request.result != UnityWebRequest.Result.Success)
                {
                    onError?.Invoke(request.error + " (" + request.responseCode + "): " + request.downloadHandler.text);
                    yield break;
                }
                onSuccess?.Invoke(request.downloadHandler.text);
            }
        }

        private IEnumerator PostJson(string path, string json, string idempotencyKey, Action<string> onSuccess, Action<string> onError, bool allowRefresh = true)
        {
            using (var request = new UnityWebRequest(baseUrl.TrimEnd('/') + path, "POST"))
            {
                request.uploadHandler = new UploadHandlerRaw(Encoding.UTF8.GetBytes(json));
                request.downloadHandler = new DownloadHandlerBuffer();
                request.timeout = timeoutSeconds;
                request.SetRequestHeader("Content-Type", "application/json");
                if (!string.IsNullOrWhiteSpace(idempotencyKey)) request.SetRequestHeader("Idempotency-Key", idempotencyKey);
                var tokenUsed = sessionToken;
                if (IsAuthenticated) request.SetRequestHeader("Authorization", "Bearer " + tokenUsed);
                yield return request.SendWebRequest();
                if (request.responseCode == 401 && allowRefresh && !string.IsNullOrWhiteSpace(tokenUsed) && IsAuthenticated)
                {
                    if (sessionToken != tokenUsed)
                    {
                        yield return PostJson(path, json, idempotencyKey, onSuccess, onError, false);
                        yield break;
                    }
                    var refreshed = false;
                    string refreshError = null;
                    yield return RefreshSessionRoutine(_ => refreshed = true, message => refreshError = message);
                    if (refreshed) { yield return PostJson(path, json, idempotencyKey, onSuccess, onError, false); yield break; }
                    onError?.Invoke("Session expired. Please sign in again. " + refreshError);
                    yield break;
                }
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
