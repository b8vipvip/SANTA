package com.santa.client;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import android.util.Log;

import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.util.Arrays;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

public final class SecureTokenStore {
    private static final String TAG = "SantaSecureTokenStore";
    private static final String KEY_ALIAS = "santa.session.aes.v1";
    private static final String PREFS_NAME = "santa_secure_session";
    private static final String TOKEN_KEY = "encrypted_session_token";
    private static final int GCM_IV_BYTES = 12;
    private static final int GCM_TAG_BITS = 128;
    private static volatile Context applicationContext;

    private SecureTokenStore() { }

    public static void initialize(Context context) {
        if (context != null) applicationContext = context.getApplicationContext();
    }

    private static SharedPreferences preferences() {
        Context context = applicationContext;
        if (context == null) throw new IllegalStateException("Secure token storage provider is not initialized.");
        return context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
    }

    private static SecretKey getOrCreateKey() throws Exception {
        KeyStore keyStore = KeyStore.getInstance("AndroidKeyStore");
        keyStore.load(null);
        if (!keyStore.containsAlias(KEY_ALIAS)) {
            KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
            KeyGenParameterSpec spec = new KeyGenParameterSpec.Builder(
                    KEY_ALIAS,
                    KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                    .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                    .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                    .setKeySize(256)
                    .setRandomizedEncryptionRequired(true)
                    .build();
            generator.init(spec);
            generator.generateKey();
        }
        return (SecretKey) keyStore.getKey(KEY_ALIAS, null);
    }

    public static boolean save(String token) {
        if (token == null || token.isEmpty()) return false;
        try {
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE, getOrCreateKey());
            byte[] iv = cipher.getIV();
            byte[] encrypted = cipher.doFinal(token.getBytes(StandardCharsets.UTF_8));
            byte[] payload = ByteBuffer.allocate(1 + iv.length + encrypted.length)
                    .put((byte) iv.length)
                    .put(iv)
                    .put(encrypted)
                    .array();
            String encoded = Base64.encodeToString(payload, Base64.NO_WRAP);
            return preferences().edit().putString(TOKEN_KEY, encoded).commit();
        } catch (Exception exception) {
            Log.e(TAG, "Unable to encrypt and persist session token.", exception);
            return false;
        }
    }

    public static String load() {
        try {
            String encoded = preferences().getString(TOKEN_KEY, "");
            if (encoded == null || encoded.isEmpty()) return "";
            byte[] payload = Base64.decode(encoded, Base64.NO_WRAP);
            if (payload.length <= 1 + GCM_IV_BYTES) throw new IllegalStateException("Stored token payload is truncated.");
            int ivLength = payload[0] & 0xff;
            if (ivLength != GCM_IV_BYTES || payload.length <= 1 + ivLength) throw new IllegalStateException("Stored token IV is invalid.");
            byte[] iv = Arrays.copyOfRange(payload, 1, 1 + ivLength);
            byte[] encrypted = Arrays.copyOfRange(payload, 1 + ivLength, payload.length);
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, getOrCreateKey(), new GCMParameterSpec(GCM_TAG_BITS, iv));
            return new String(cipher.doFinal(encrypted), StandardCharsets.UTF_8);
        } catch (Exception exception) {
            Log.w(TAG, "Stored session token could not be decrypted; clearing the stale value.", exception);
            try { preferences().edit().remove(TOKEN_KEY).commit(); } catch (Exception ignored) { }
            return "";
        }
    }

    public static boolean clear() {
        try {
            return preferences().edit().remove(TOKEN_KEY).commit();
        } catch (Exception exception) {
            Log.e(TAG, "Unable to clear stored session token.", exception);
            return false;
        }
    }
}
