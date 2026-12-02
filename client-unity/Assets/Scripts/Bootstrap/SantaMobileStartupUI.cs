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
        private Vector2 appearanceScroll;
        private bool editingAppearance;
        private bool appearanceSaving;
        private CharacterSnapshot editingCharacter;
        private CharacterAppearance appearanceDraft = CharacterAppearance.CreateDefault();
        private CharacterAppearancePreview appearancePreview;
        private Font font;
        private GUIStyle centeredStyle;

        private static readonly string[] GenderValues = { "male", "female" };
        private static readonly string[] GenderLabels = { "男", "女" };
        private static readonly string[] SkinValues = { "light", "fair", "medium", "tan", "dark" };
        private static readonly string[] SkinLabels = { "浅白", "白皙", "自然", "小麦", "深色" };
        private static readonly string[] FaceValues = { "oval", "round", "square", "heart" };
        private static readonly string[] FaceLabels = { "椭圆", "圆脸", "方脸", "心形" };
        private static readonly string[] EyeShapeValues = { "almond", "round", "narrow" };
        private static readonly string[] EyeShapeLabels = { "杏眼", "圆眼", "细长" };
        private static readonly string[] EyeColorValues = { "brown", "blue", "green", "gray", "hazel" };
        private static readonly string[] EyeColorLabels = { "棕色", "蓝色", "绿色", "灰色", "榛色" };
        private static readonly string[] HairStyleValues = { "short", "long", "ponytail", "bun", "shaved", "wavy" };
        private static readonly string[] HairStyleLabels = { "短发", "长发", "马尾", "发髻", "寸头", "卷发" };
        private static readonly string[] HairColorValues = { "black", "dark_brown", "brown", "auburn", "blonde", "gray" };
        private static readonly string[] HairColorLabels = { "黑色", "深棕", "棕色", "赤褐", "金色", "灰色" };
        private static readonly string[] BrowValues = { "natural", "straight", "arched" };
        private static readonly string[] BrowLabels = { "自然", "平直", "上扬" };
        private static readonly string[] MouthValues = { "neutral", "smile", "wide" };
        private static readonly string[] MouthLabels = { "自然", "微笑", "宽唇" };
        private static readonly string[] TopStyleValues = { "shirt", "tunic", "jacket", "blouse" };
        private static readonly string[] TopStyleLabels = { "衬衫", "长袍", "夹克", "上衣" };
        private static readonly string[] TopColorValues = { "blue", "red", "green", "black", "white", "brown", "yellow" };
        private static readonly string[] TopColorLabels = { "蓝色", "红色", "绿色", "黑色", "白色", "棕色", "黄色" };
        private static readonly string[] BottomStyleValues = { "trousers", "skirt", "shorts" };
        private static readonly string[] BottomStyleLabels = { "长裤", "裙装", "短裤" };
        private static readonly string[] BottomColorValues = { "charcoal", "black", "navy", "brown", "gray", "khaki" };
        private static readonly string[] BottomColorLabels = { "炭灰", "黑色", "藏青", "棕色", "灰色", "卡其" };
        private static readonly string[] AccessoryValues = { "none", "glasses", "headband" };
        private static readonly string[] AccessoryLabels = { "无", "眼镜", "发带" };

        private void Awake()
        {
            font = Font.CreateDynamicFontFromOSFont(new[] { "Noto Sans CJK SC", "Noto Sans CJK", "Roboto", "Arial" }, 28);
            appearancePreview = GetComponent<CharacterAppearancePreview>();
            if (appearancePreview == null) appearancePreview = gameObject.AddComponent<CharacterAppearancePreview>();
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
            else if (editingAppearance)
            {
                DrawAppearancePanel();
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
                GUILayout.BeginHorizontal();
                if (GUILayout.Button(name + " · " + city + " · " + character.ageAtCreation + " 岁", GUILayout.Height(62)))
                {
                    status = "正在进入城市…";
                    showRoster = false;
                    rosterController.SelectCharacter(character.characterId);
                }
                if (GUILayout.Button("外观", GUILayout.Width(116), GUILayout.Height(62))) BeginEditAppearance(character);
                GUILayout.EndHorizontal();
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
                GUILayout.Label("角色外观定制");
                DrawAppearanceEditor();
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
            birthplaceController.CreateAdultCharacter(characterName.Trim(), age, "secondary_graduate", CloneAppearance(appearanceDraft), Guid.NewGuid().ToString("N"));
        }

        private void DrawAppearancePanel()
        {
            GUILayout.Label("编辑角色外观 · " + (editingCharacter != null ? editingCharacter.displayName : ""));
            DrawAppearanceEditor();
            GUILayout.BeginHorizontal();
            GUI.enabled = !appearanceSaving;
            if (GUILayout.Button(appearanceSaving ? "正在保存…" : "保存外观", GUILayout.Height(68)))
            {
                if (editingCharacter == null || rosterController == null) status = "请选择一个有效角色。";
                else
                {
                    appearanceSaving = true;
                    status = "正在保存角色外观…";
                    rosterController.UpdateAppearance(editingCharacter.characterId, CloneAppearance(appearanceDraft), updated =>
                    {
                        appearanceSaving = false;
                        editingCharacter = updated;
                        editingAppearance = false;
                        status = "角色外观已保存。";
                    }, message => { appearanceSaving = false; OnFailure(message); });
                }
            }
            GUI.enabled = true;
            if (GUILayout.Button("取消", GUILayout.Height(68)))
            {
                editingAppearance = false;
                editingCharacter = null;
                appearanceSaving = false;
            }
            GUILayout.EndHorizontal();
        }

        private void BeginEditAppearance(CharacterSnapshot character)
        {
            if (character == null) return;
            editingCharacter = character;
            appearanceDraft = CloneAppearance(character.appearance);
            appearanceScroll = Vector2.zero;
            editingAppearance = true;
            appearanceSaving = false;
        }

        private void DrawAppearanceEditor()
        {
            if (appearanceDraft == null) appearanceDraft = CharacterAppearance.CreateDefault();
            appearancePreview?.SetVisible(true);
            appearancePreview?.SetAppearance(appearanceDraft);
            if (appearancePreview != null && appearancePreview.PreviewTexture != null)
            {
                var previewRect = GUILayoutUtility.GetRect(220f, 220f, GUILayout.ExpandWidth(true));
                GUI.DrawTexture(previewRect, appearancePreview.PreviewTexture, ScaleMode.ScaleToFit, false);
            }
            appearanceScroll = GUILayout.BeginScrollView(appearanceScroll, GUILayout.Height(Mathf.Clamp(Screen.height * 0.34f, 210f, 360f)));
            DrawAppearancePicker("性别", GenderValues, GenderLabels, appearanceDraft.gender, value => appearanceDraft.gender = value);
            DrawAppearancePicker("肤色", SkinValues, SkinLabels, appearanceDraft.skinTone, value => appearanceDraft.skinTone = value);
            DrawAppearancePicker("脸型", FaceValues, FaceLabels, appearanceDraft.faceShape, value => appearanceDraft.faceShape = value);
            DrawAppearancePicker("眼型", EyeShapeValues, EyeShapeLabels, appearanceDraft.eyeShape, value => appearanceDraft.eyeShape = value);
            DrawAppearancePicker("眼睛颜色", EyeColorValues, EyeColorLabels, appearanceDraft.eyeColor, value => appearanceDraft.eyeColor = value);
            DrawAppearancePicker("发型", HairStyleValues, HairStyleLabels, appearanceDraft.hairStyle, value => appearanceDraft.hairStyle = value);
            DrawAppearancePicker("发色", HairColorValues, HairColorLabels, appearanceDraft.hairColor, value => appearanceDraft.hairColor = value);
            DrawAppearancePicker("眉形", BrowValues, BrowLabels, appearanceDraft.browShape, value => appearanceDraft.browShape = value);
            DrawAppearancePicker("嘴型", MouthValues, MouthLabels, appearanceDraft.mouthShape, value => appearanceDraft.mouthShape = value);
            DrawAppearancePicker("上衣款式", TopStyleValues, TopStyleLabels, appearanceDraft.topStyle, value => appearanceDraft.topStyle = value);
            DrawAppearancePicker("上衣颜色", TopColorValues, TopColorLabels, appearanceDraft.topColor, value => appearanceDraft.topColor = value);
            DrawAppearancePicker("下装款式", BottomStyleValues, BottomStyleLabels, appearanceDraft.bottomStyle, value => appearanceDraft.bottomStyle = value);
            DrawAppearancePicker("下装颜色", BottomColorValues, BottomColorLabels, appearanceDraft.bottomColor, value => appearanceDraft.bottomColor = value);
            DrawAppearancePicker("配饰", AccessoryValues, AccessoryLabels, appearanceDraft.accessory, value => appearanceDraft.accessory = value);
            GUILayout.EndScrollView();
        }

        private static void DrawAppearancePicker(string title, string[] values, string[] labels, string currentValue, Action<string> onSelected)
        {
            GUILayout.Label(title);
            var selected = Array.IndexOf(values, currentValue);
            if (selected < 0) selected = 0;
            var columns = values.Length <= 2 ? 2 : 3;
            var next = GUILayout.SelectionGrid(selected, labels, columns, GUILayout.Height(Mathf.Max(54f, Mathf.Ceil(values.Length / (float)columns) * 48f)));
            if (next >= 0 && next < values.Length && next != selected) onSelected?.Invoke(values[next]);
        }

        private static CharacterAppearance CloneAppearance(CharacterAppearance source)
        {
            source = source ?? CharacterAppearance.CreateDefault();
            return new CharacterAppearance
            {
                gender = source.gender, skinTone = source.skinTone, faceShape = source.faceShape, eyeShape = source.eyeShape,
                eyeColor = source.eyeColor, hairStyle = source.hairStyle, hairColor = source.hairColor, browShape = source.browShape,
                mouthShape = source.mouthShape, topStyle = source.topStyle, topColor = source.topColor,
                bottomStyle = source.bottomStyle, bottomColor = source.bottomColor, accessory = source.accessory
            };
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
        private void OnSignedOut() { status = "已退出登录。"; showRoster = false; creatingCharacter = false; editingAppearance = false; editingCharacter = null; inWorld = false; appearancePreview?.SetVisible(false); }
        private void OnWorldEntered(CharacterSnapshot character)
        {
            var city = string.IsNullOrWhiteSpace(character.currentCityId) ? character.birthplaceCityId : character.currentCityId;
            status = "已进入 " + city;
            inWorld = true;
            showRoster = false;
            creatingCharacter = false;
            editingAppearance = false;
            appearancePreview?.SetVisible(false);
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
