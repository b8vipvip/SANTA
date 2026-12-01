# SANTA Android Client

**Engine:** Unity 6.3 LTS (6000.3.0f1)  
**Render pipeline:** URP  
**First-release platform:** Android only  
**Language:** C#

## Open the project

1. Install Unity Hub and Unity Editor 6000.3 LTS.
2. Add Android Build Support, Android SDK & NDK Tools, and OpenJDK for that Editor version.
3. Open this `client-unity` directory in Unity Hub.
4. Wait for the Universal Render Pipeline package to resolve.
5. In Unity, run **SANTA → Generate Five City Greybox Scenes**.
6. Open any generated scene under `Assets/Scenes/CityBlockouts` and press Play.

The generated city scenes are procedural greybox layouts from the five-city seed. They demonstrate a connected road grid, building lots and functional POI markers; they are not final art, a finished open world, or real-world geospatial boundaries.

## Android API development

The default API URL is `http://10.0.2.2:8080` for the Android emulator. A physical device must use a reachable LAN address or HTTPS deployment URL configured in the `WorldApiClient` inspector.

The Android manifest currently allows cleartext HTTP only to simplify local development. Do not ship that setting in a production build. Production must use HTTPS, account authentication, server-side persistent storage and authorization.

## Current client scope

Implemented:
- Android bootstrap and device capability logging.
- Birthplace catalog, character preview/create API client.
- Downloadable city blockout API DTOs.
- Five procedural greybox scene generation.

Not yet implemented:
- Final five-city art, buildings/interiors, player controller and animation.
- Complete character creation UI and gameplay HUD.
- Production authentication, secure session/token handling and HTTPS-only manifest.
- Persistent API/database integration, live multiplayer synchronization and anti-cheat.
- Device compatibility certification and real Android profiling.
