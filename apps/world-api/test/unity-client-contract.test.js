import {readFileSync} from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";

const read=path=>readFileSync(new URL("../../../"+path,import.meta.url),"utf8");
const apiClient=read("client-unity/Assets/Scripts/World/WorldApiClient.cs");
const authController=read("client-unity/Assets/Scripts/World/AccountAuthController.cs");
const birthplaceController=read("client-unity/Assets/Scripts/World/BirthplaceSelectionController.cs");
const dtos=read("client-unity/Assets/Scripts/World/WorldDtos.cs");
const secureStore=read("client-unity/Assets/Plugins/Android/SantaSecureStorage.androidlib/src/main/java/com/santa/client/SecureTokenStore.java");
const secureProvider=read("client-unity/Assets/Plugins/Android/SantaSecureStorage.androidlib/src/main/java/com/santa/client/SantaSecureStorageInitProvider.java");
const secureManifest=read("client-unity/Assets/Plugins/Android/AndroidManifest.xml");

test("Unity client exposes authenticated account lifecycle and protected character access",()=>{
 for(const method of ["Register(","Login(","RefreshSession(","Logout(","GetCurrentAccount(","GetCharacters(","CreateCharacter("])assert.ok(apiClient.includes(method),"missing WorldApiClient."+method);
 assert.match(apiClient,/SetRequestHeader\("Authorization",\s*"Bearer "\s*\+\s*sessionToken\)/);
 assert.match(apiClient,/RefreshSessionRoutine/);
 assert.match(apiClient,/refreshWaiters/);
 assert.match(apiClient,/refreshInProgress/);
 assert.match(apiClient,/LoadStoredSessionToken/);
 assert.match(apiClient,/SaveStoredSessionToken/);
 assert.match(apiClient,/AndroidJavaClass/);
 assert.match(apiClient,/if \(!IsAuthenticated\)/);
 assert.match(authController,/apiClient\.Register/);
 assert.match(authController,/apiClient\.Login/);
 assert.match(authController,/apiClient\.Logout/);
 assert.match(birthplaceController,/apiClient\.IsAuthenticated/);
 assert.match(dtos,/class AccountSessionEnvelope/);
 assert.match(dtos,/class CharacterListResponse/);
 assert.match(secureStore,/AndroidKeyStore/);
 assert.match(secureStore,/AES\/GCM\/NoPadding/);
 assert.match(secureStore,/GCMParameterSpec/);
 assert.match(secureProvider,/SecureTokenStore\.initialize/);
 assert.match(secureManifest,/allowBackup="false"/);
 assert.doesNotMatch(apiClient,/PlayerPrefs/,"session tokens must not be stored in plaintext PlayerPrefs");
});
