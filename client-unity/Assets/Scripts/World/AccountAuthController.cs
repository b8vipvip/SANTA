using System;
using UnityEngine;

namespace Santa.Client.World
{
    // Bind UI form/button events to these methods. Passwords are never retained by this controller.
    public sealed class AccountAuthController : MonoBehaviour
    {
        [SerializeField] private WorldApiClient apiClient;

        public AccountSnapshot CurrentAccount { get; private set; }
        public bool IsAuthenticated => apiClient != null && apiClient.IsAuthenticated;

        public event Action<AccountSnapshot> Authenticated;
        public event Action SignedOut;
        public event Action<string> Failed;

        private void Start()
        {
            if (apiClient != null && apiClient.IsAuthenticated) ValidateCurrentSession();
        }

        public void Register(string email, string password)
        {
            if (!RequireApi()) return;
            apiClient.Register(email, password, response => SetAccount(response.account), message => Failed?.Invoke(message));
        }

        public void Login(string email, string password)
        {
            if (!RequireApi()) return;
            apiClient.Login(email, password, response => SetAccount(response.account), message => Failed?.Invoke(message));
        }

        public void ValidateCurrentSession()
        {
            if (!RequireApi()) return;
            if (!apiClient.IsAuthenticated) { Failed?.Invoke("No active session. Please sign in."); return; }
            apiClient.GetCurrentAccount(account => SetAccount(account), message => Failed?.Invoke(message));
        }

        public void Logout()
        {
            if (!RequireApi()) return;
            apiClient.Logout(() =>
            {
                CurrentAccount = null;
                SignedOut?.Invoke();
            }, message => Failed?.Invoke(message));
        }

        private bool RequireApi()
        {
            if (apiClient != null) return true;
            Failed?.Invoke("WorldApiClient is not assigned.");
            return false;
        }

        private void SetAccount(AccountSnapshot account)
        {
            if (account == null) { Failed?.Invoke("The server returned an empty account."); return; }
            CurrentAccount = account;
            Authenticated?.Invoke(account);
        }
    }
}
