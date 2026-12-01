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
- Runtime IMGUI account registration/login/logout, account lookup, character roster, birthplace selection and adult character creation.
- Bearer session handling with automatic refresh/retry after an expired session.
- Birthplace catalog, character preview/create API client and downloadable city blockout DTOs.
- Five procedural greybox scene generation with server-fed runtime blockout loading and collision geometry.
- Account-scoped character roster loading/selection with five permanent character slots.
- Runtime city entry and a scaled third-person capsule controller with left-touch movement and right-touch camera look.

Not yet implemented:
- Final five-city art, interiors, vehicles, NPCs, animation and production-grade movement/physics.
- Production gameplay HUD, settings screens, touch joystick artwork and full localization.
- HTTPS-only production manifest and certificate/pinning policy; the current manifest still permits cleartext HTTP for local emulator development and must be changed in release builds.
- Persistent live multiplayer synchronization and anti-cheat.
- Device compatibility certification and real Android profiling.
