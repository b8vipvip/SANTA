using System;
using UnityEngine;

namespace Santa.Client.World
{
    public sealed class BirthplaceSelectionController : MonoBehaviour
    {
        [SerializeField] private WorldApiClient apiClient;
        [SerializeField] private string selectedCityId;

        public BirthplaceOption[] Options { get; private set; } = Array.Empty<BirthplaceOption>();
        public string SelectedCityId => selectedCityId;

        public event Action<BirthplaceOption[]> CatalogLoaded;
        public event Action<BirthplaceOption> BirthplaceSelected;
        public event Action<CharacterSnapshot> CharacterCreated;
        public event Action<string> Failed;

        public void LoadOptions()
        {
            if (apiClient == null) { Failed?.Invoke("WorldApiClient is not assigned."); return; }
            apiClient.GetBirthplaces(options =>
            {
                Options = options ?? Array.Empty<BirthplaceOption>();
                if (string.IsNullOrEmpty(selectedCityId) && Options.Length > 0)
                    SelectBirthplace(Options[0].cityId);
                CatalogLoaded?.Invoke(Options);
            }, message => Failed?.Invoke(message));
        }

        public void SelectBirthplace(string cityId)
        {
            foreach (var option in Options)
            {
                if (option.cityId != cityId) continue;
                selectedCityId = cityId;
                BirthplaceSelected?.Invoke(option);
                return;
            }
            Failed?.Invoke("The selected birthplace is not in the server catalog.");
        }

        public void CreateSinglePlayerCharacter(string displayName, int age, string backgroundId, CharacterAppearance appearance,
            string characterId, string saveId, string idempotencyKey, Action<CharacterSnapshot> onSuccess, Action<string> onError)
        {
            if (apiClient == null) { onError?.Invoke("WorldApiClient is not assigned."); return; }
            if (!apiClient.IsAuthenticated) { onError?.Invoke("Sign in before reserving a single-player character slot."); return; }
            if (age < 18 || age > 75) { onError?.Invoke("Character age must be between 18 and 75."); return; }
            if (string.IsNullOrWhiteSpace(selectedCityId)) { onError?.Invoke("Select a birthplace before creating a character."); return; }
            var request = new CharacterCreateRequest
            {
                characterId = characterId,
                mode = "singleplayer",
                saveId = saveId,
                birthplaceCityId = selectedCityId,
                age = age,
                backgroundId = string.IsNullOrWhiteSpace(backgroundId) ? "secondary_graduate" : backgroundId,
                displayName = displayName,
                appearance = appearance ?? CharacterAppearance.CreateDefault()
            };
            apiClient.CreateCharacter(request, idempotencyKey,
                envelope =>
                {
                    if (envelope == null || envelope.character == null) { onError?.Invoke("The server returned an empty single-player character."); return; }
                    onSuccess?.Invoke(envelope.character);
                }, onError);
        }

        public void CreateAdultCharacter(string displayName, int age, string backgroundId, CharacterAppearance appearance, string idempotencyKey)
        {
            if (apiClient == null) { Failed?.Invoke("WorldApiClient is not assigned."); return; }
            if (!apiClient.IsAuthenticated) { Failed?.Invoke("Sign in or register before creating a character."); return; }
            if (age < 18 || age > 75) { Failed?.Invoke("Character age must be between 18 and 75."); return; }
            if (string.IsNullOrWhiteSpace(selectedCityId)) { Failed?.Invoke("Select a birthplace before creating a character."); return; }
            var request = new CharacterCreateRequest
            {
                birthplaceCityId = selectedCityId,
                age = age,
                backgroundId = string.IsNullOrWhiteSpace(backgroundId) ? "secondary_graduate" : backgroundId,
                displayName = displayName,
                appearance = appearance ?? CharacterAppearance.CreateDefault()
            };
            apiClient.CreateCharacter(request, idempotencyKey,
                envelope => CharacterCreated?.Invoke(envelope.character),
                message => Failed?.Invoke(message));
        }
    }
}
