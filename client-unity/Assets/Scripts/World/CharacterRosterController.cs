using System;
using UnityEngine;

namespace Santa.Client.World
{
    public sealed class CharacterRosterController : MonoBehaviour
    {
        public const int MaximumCharacterSlots = 5;

        [SerializeField] private WorldApiClient apiClient;
        [SerializeField] private AccountAuthController authController;
        [SerializeField] private BirthplaceSelectionController birthplaceController;

        public CharacterSnapshot[] Characters { get; private set; } = Array.Empty<CharacterSnapshot>();
        public CharacterSnapshot SelectedCharacter { get; private set; }
        public int AvailableSlots => Mathf.Max(0, MaximumCharacterSlots - Characters.Length);
        public bool CanCreateCharacter => AvailableSlots > 0;

        public event Action<CharacterSnapshot[]> RosterLoaded;
        public event Action<CharacterSnapshot> CharacterSelected;
        public event Action<string> Failed;

        private string pendingSelectionId;

        private void OnEnable()
        {
            if (authController != null)
            {
                authController.Authenticated += HandleAuthenticated;
                authController.SignedOut += HandleSignedOut;
            }
            if (birthplaceController != null) birthplaceController.CharacterCreated += HandleCharacterCreated;
        }

        private void OnDisable()
        {
            if (authController != null)
            {
                authController.Authenticated -= HandleAuthenticated;
                authController.SignedOut -= HandleSignedOut;
            }
            if (birthplaceController != null) birthplaceController.CharacterCreated -= HandleCharacterCreated;
        }

        private void Start()
        {
            if (apiClient != null && apiClient.IsAuthenticated) Refresh();
        }

        public void Refresh()
        {
            if (apiClient == null) { Failed?.Invoke("WorldApiClient is not assigned."); return; }
            if (!apiClient.IsAuthenticated) { Failed?.Invoke("Sign in before loading the character roster."); return; }
            apiClient.GetCharacters(response =>
            {
                Characters = response != null && response.items != null ? response.items : Array.Empty<CharacterSnapshot>();
                if (!string.IsNullOrWhiteSpace(pendingSelectionId))
                {
                    var pending = pendingSelectionId;
                    pendingSelectionId = null;
                    SelectCharacter(pending);
                }
                else if (SelectedCharacter != null && !Contains(SelectedCharacter.characterId))
                {
                    SelectedCharacter = null;
                }
                RosterLoaded?.Invoke(Characters);
            }, message => Failed?.Invoke(message));
        }

        public void SelectCharacter(string characterId)
        {
            foreach (var character in Characters)
            {
                if (character == null || character.characterId != characterId) continue;
                SelectedCharacter = character;
                CharacterSelected?.Invoke(character);
                return;
            }
            Failed?.Invoke("The selected character is not in this account's roster.");
        }

        private bool Contains(string characterId)
        {
            foreach (var character in Characters)
                if (character != null && character.characterId == characterId) return true;
            return false;
        }

        public void UpdateAppearance(string characterId, CharacterAppearance appearance, Action<CharacterSnapshot> onSuccess, Action<string> onError)
        {
            if (apiClient == null) { onError?.Invoke("WorldApiClient is not assigned."); return; }
            if (!apiClient.IsAuthenticated) { onError?.Invoke("Sign in before editing character appearance."); return; }
            CharacterSnapshot target = null;
            foreach (var item in Characters)
                if (item != null && item.characterId == characterId) { target = item; break; }
            if (target == null) { onError?.Invoke("The selected character is not in this account's roster."); return; }
            var request = new CharacterAppearanceUpdateRequest
            {
                appearance = appearance ?? CharacterAppearance.CreateDefault(),
                expectedVersion = target.appearanceVersion > 0 ? target.appearanceVersion : 1
            };
            apiClient.UpdateCharacterAppearance(characterId, request, Guid.NewGuid().ToString("N"), envelope =>
            {
                if (envelope == null || envelope.character == null) { onError?.Invoke("The server returned an empty character appearance."); return; }
                for (var i = 0; i < Characters.Length; i++)
                    if (Characters[i] != null && Characters[i].characterId == characterId) Characters[i] = envelope.character;
                if (SelectedCharacter != null && SelectedCharacter.characterId == characterId) SelectedCharacter = envelope.character;
                RosterLoaded?.Invoke(Characters);
                onSuccess?.Invoke(envelope.character);
            }, onError);
        }

        private void HandleAuthenticated(AccountSnapshot _) { Refresh(); }

        private void HandleSignedOut()
        {
            Characters = Array.Empty<CharacterSnapshot>();
            SelectedCharacter = null;
            pendingSelectionId = null;
            RosterLoaded?.Invoke(Characters);
        }

        private void HandleCharacterCreated(CharacterSnapshot character)
        {
            if (character == null) { Failed?.Invoke("The server returned an empty character."); return; }
            pendingSelectionId = character.characterId;
            Refresh();
        }
    }
}
