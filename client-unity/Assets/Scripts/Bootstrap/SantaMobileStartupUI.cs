using System;
using Santa.Client.World;
using UnityEngine;

namespace Santa.Client.Bootstrap
{
    // Lightweight IMGUI onboarding screen for the first Android vertical slice.
    // It can be replaced by the production UGUI/TMP skin without changing the API controllers.
    public sealed class SantaMobileStartupUI : MonoBehaviour
    {
        [SerializeField] private AccountAuthController authController;
        [SerializeField] private CharacterRosterController rosterController;
        [SerializeField] private BirthplaceSelectionController birthplaceController;
        [SerializeField] private CityWorldEntryController worldEntryController;

        private string email = "", password = "", characterName = "", characterAge = "18", status = "请登录或注册账户";
        private BirthplaceOption[] cities = Array.Empty<BirthplaceOption>();
        private int cityIndex;
        private bool creatingCharacter;
        private bool showRoster;
        private bool inWorld;
        private Vector2 rosterScroll;
        private Font font;
        private GUIStyle centeredStyle;

        private void Awake()
        {
            font = Font.CreateDynamicFontFromOSFont(new[] { "Noto Sans CJK SC", "Noto Sans CJK", "Roboto", "Arial" }, 28);
        }

        private void OnEnable()
        {
            if (authController != null) { authController.Authenticated += OnAuthenticated; authController.SignedOut += OnSignedOut; authController.Failed += OnFailure; }
            if (rosterController != null) { rosterController.RosterLoaded += OnRosterLoaded; rosterController.Failed += OnFailure; }
            if (birthplaceController != null) { birthplaceController.CatalogLoaded += OnCitiesLoaded; birthplaceController.BirthplaceSelected += OnCitySelected; birthplaceController.Failed += OnFailure; }
            if (worldEntryController != null) { worldEntryController.WorldEntered += OnWorldEntered; worldEntryController.Failed += OnWorldFailure; }
        }

        private void OnDisable()
        {
            if (authController != null) { authController.Authenticated -= OnAuthenticated; authController.SignedOut -= OnSignedOut; authController.Failed -= OnFailure; }
            if (rosterController != null) { rosterController.RosterLoaded -= OnRosterLoaded; rosterController.Failed -= OnFailure; }
            if (birthplaceController != null) { birthplaceController.CatalogLoaded -= OnCitiesLoaded; birthplaceController.BirthplaceSelected -= OnCitySelected; birthplaceController.Failed -= OnFailure; }
            if (worldEntryController != null) { worldEntryController.WorldEntered -= OnWorldEntered; worldEntryController.Failed -= OnWorldFailure; }
        }

        private void Start()
        {
            birthplaceController?.LoadOptions();
            if (authController != null && authController.IsAuthenticated) { showRoster = true; rosterController?.Refresh(); }
        }

        private void OnGUI()
        {
            var oldFont = GUI.skin.font;
            if (font != null) GUI.skin.font = font;
            GUI.skin.label.fontSize = 26;
            GUI.skin.button.fontSize = 27;
            GUI.skin.textField.fontSize = 26;
            GUI.skin.box.fontSize = 25;

            var width = Mathf.Min(980f, Screen.width - 36f);
            var height = Mathf.Min(920f, Screen.height - 36f);
            var rect = new Rect((Screen.width - width) * 0.5f, (Screen.height - height) * 0.5f, width, height);
            GUILayout.BeginArea(rect, GUI.skin.box);
            GUILayout.BeginVertical();
            GUILayout.Space(12);
            GUILayout.Label("SANTA · 平行世界", CenteredStyle());
            GUILayout.Label(status, CenteredStyle());
            GUILayout.Space(16);

            if (authController == null || !authController.IsAuthenticated)
            {
                DrawAccountPanel();
            }
            else if (inWorld && !showRoster)
            {
                GUILayout.Label("已进入世界。左侧拖动移动，右侧拖动调整视角。");
                if (GUILayout.Button("角色菜单", GUILayout.Height(68))) { showRoster = true; rosterController?.Refresh(); }
            }
            else if (creatingCharacter)
            {
                DrawCreatePanel();
            }
            else
            {
                DrawRosterPanel();
            }

            GUILayout.EndVertical();
            GUILayout.EndArea();
            GUI.skin.font = oldFont;
        }

        private void DrawAccountPanel()
        {
            GUILayout.Label("账户登录 / 注册");
            email = GUILayout.TextField(email, GUILayout.Height(62));
            password = GUILayout.PasswordField(password, '*', GUILayout.Height(62));
            GUILayout.Space(10);
            if (GUILayout.Button("登录", GUILayout.Height(68))) authController?.Login(email.Trim(), password);
            if (GUILayout.Button("注册新账户", GUILayout.Height(68))) authController?.Register(email.Trim(), password);
        }

        private void DrawRosterPanel()
        {
            GUILayout.Label("选择角色（每个账户最多 5 个）");
            var characters = rosterController != null ? rosterController.Characters : Array.Empty<CharacterSnapshot>();
            rosterScroll = GUILayout.BeginScrollView(rosterScroll, GUILayout.Height(Mathf.Max(180f, heightForRoster())));
            if (characters.Length == 0) GUILayout.Label("你还没有角色。创建一个成年角色开始生活。");
            foreach (var character in characters)
            {
                if (character == null) continue;
                var name = string.IsNullOrWhiteSpace(character.displayName) ? character.characterId : character.displayName;
                var city = string.IsNullOrWhiteSpace(character.currentCityId) ? character.birthplaceCityId : character.currentCityId;
                if (GUILayout.Button(name + " · " + city + " · " + character.ageAtCreation + " 岁", GUILayout.Height(62)))
                {
                    status = "正在进入城市…";
                    showRoster = false;
                    rosterController.SelectCharacter(character.characterId);
                }
            }
            GUILayout.EndScrollView();
            if (rosterController != null && rosterController.CanCreateCharacter && GUILayout.Button("创建成年角色", GUILayout.Height(68)))
                creatingCharacter = true;
            if (GUILayout.Button("刷新角色", GUILayout.Height(58))) rosterController?.Refresh();
            if (GUILayout.Button("退出登录", GUILayout.Height(58))) authController?.Logout();
        }

        private float heightForRoster() => Mathf.Clamp(Screen.height * 0.38f, 220f, 520f);

        private void DrawCreatePanel()
        {
            GUILayout.Label("创建成年角色");
            characterName = GUILayout.TextField(characterName, GUILayout.Height(62));
            characterAge = GUILayout.TextField(characterAge, GUILayout.Height(62));
            GUILayout.Space(10);
            if (cities.Length == 0) GUILayout.Label("正在加载出生地…");
            else
            {
                var city = cities[cityIndex];
                GUILayout.Label("出生地：" + city.cityName + " · " + city.regionName + " · " + city.countryName);
                GUILayout.Label(city.continentName + " · 货币：" + city.currencyName + " (" + city.currencyCode + ")");
                GUILayout.Label("生活成本指数 " + city.localCostIndex.ToString("0.0") + " · 工资指数 " + city.wageIndex.ToString("0.0"));
                GUILayout.Label("城市类型：" + city.cityArchetype);
                GUILayout.Label("主要产业：" + string.Join("、", city.industries ?? Array.Empty<string>()));
                GUILayout.Label("常用语言：" + string.Join("、", city.languages ?? Array.Empty<string>()));
                GUILayout.BeginHorizontal();
                if (GUILayout.Button("上一个", GUILayout.Height(58))) SelectCity((cityIndex - 1 + cities.Length) % cities.Length);
                if (GUILayout.Button("下一个", GUILayout.Height(58))) SelectCity((cityIndex + 1) % cities.Length);
                GUILayout.EndHorizontal();
            }
            if (GUILayout.Button("创建并进入世界", GUILayout.Height(68))) CreateCharacter();
            if (GUILayout.Button("返回角色列表", GUILayout.Height(58))) creatingCharacter = false;
        }

        private void CreateCharacter()
        {
            if (rosterController == null || !rosterController.CanCreateCharacter) { status = "角色槽位已满，最多创建 5 个角色。"; creatingCharacter = false; return; }
            if (cities.Length == 0) { status = "出生地目录尚未加载完成。"; return; }
            if (!int.TryParse(characterAge, out var age) || age < 18 || age > 75) { status = "角色年龄必须在 18 至 75 岁之间。"; return; }
            if (string.IsNullOrWhiteSpace(characterName)) { status = "请填写角色姓名。"; return; }
            birthplaceController.SelectBirthplace(cities[cityIndex].cityId);
            status = "正在创建角色…";
            birthplaceController.CreateAdultCharacter(characterName.Trim(), age, "secondary_graduate", Guid.NewGuid().ToString("N"));
        }

        private void SelectCity(int index)
        {
            cityIndex = index;
            birthplaceController.SelectBirthplace(cities[cityIndex].cityId);
        }

        private void OnCitiesLoaded(BirthplaceOption[] options)
        {
            cities = options ?? Array.Empty<BirthplaceOption>();
            cityIndex = 0;
            if (cities.Length > 0 && !string.IsNullOrWhiteSpace(birthplaceController.SelectedCityId))
                for (var i = 0; i < cities.Length; i++) if (cities[i].cityId == birthplaceController.SelectedCityId) cityIndex = i;
        }

        private void OnCitySelected(BirthplaceOption option)
        {
            for (var i = 0; i < cities.Length; i++) if (cities[i].cityId == option.cityId) cityIndex = i;
        }

        private void OnRosterLoaded(CharacterSnapshot[] _) { status = "角色列表已更新。"; }
        private void OnAuthenticated(AccountSnapshot account) { status = "登录成功：" + account.email; showRoster = true; creatingCharacter = false; }
        private void OnSignedOut() { status = "已退出登录。"; showRoster = false; creatingCharacter = false; inWorld = false; }
        private void OnWorldEntered(CharacterSnapshot character)
        {
            var city = string.IsNullOrWhiteSpace(character.currentCityId) ? character.birthplaceCityId : character.currentCityId;
            status = "已进入 " + city;
            inWorld = true;
            showRoster = false;
            creatingCharacter = false;
        }
        private void OnWorldFailure(string message) { status = message; inWorld = false; showRoster = true; }
        private void OnFailure(string message) { status = message; if (authController == null || !authController.IsAuthenticated) showRoster = false; }

        private GUIStyle CenteredStyle()
        {
            if (centeredStyle == null)
                centeredStyle = new GUIStyle(GUI.skin.label) { alignment = TextAnchor.MiddleCenter, fontSize = 30, wordWrap = true };
            return centeredStyle;
        }
    }
}
