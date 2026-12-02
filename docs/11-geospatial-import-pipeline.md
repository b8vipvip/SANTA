# 11 — 真实地理数据导入与广府地图生产管线

- 状态：导入工具已实现；真实源数据授权与导入待执行
- 版本：1.0

## 1. 目标

把已获得商业使用许可的 WGS84 GeoJSON 数据转换为游戏统一的本地米制坐标，作为广府及后续城市真实地理参考、道路网络、建筑轮廓、土地利用、水系和 POI 的输入。

当前五城灰盒使用原创示意坐标，**不是现实地图数据**。不得把灰盒道路、地块或国家边界误称为真实 GIS 数据。

## 2. 支持的数据

导入工具支持 GeoJSON FeatureCollection 中的 Point、MultiPoint、LineString、MultiLineString、Polygon、MultiPolygon 和 GeometryCollection。推荐按图层拆分：
- 行政区/规划边界：Polygon 或 MultiPolygon。
- 道路中心线：LineString 或 MultiLineString。
- 建筑轮廓和地块：Polygon 或 MultiPolygon。
- 公园、学校、车站、银行、医院、商场等 POI：Point 或 MultiPoint。
- 河流、水域和海岸线：LineString、MultiLineString 或 Polygon。

源坐标只接受 EPSG:4326/WGS84。工具按城市中心点计算 UTM 分区，并转换为城市局部米制坐标；默认只接受距中心点经纬度各 0.5 度以内的数据，避免误把其他区域导入同一城市切片。

## 3. 数据授权门槛

可选来源之一是 OpenStreetMap 原始地理数据：OSMF 说明其数据采用 ODbL 1.0，可用于商业用途，但必须署名；分发数据或衍生数据库时需要遵守 share-alike。OSM 标准瓦片服务不等于可免费商用的瓦片 API。正式使用前必须保留来源、版本和许可证记录，并完成项目法律审核。参考：<https://www.openstreetmap.org/copyright>。

每次导入必须提供来源 manifest：
- 数据集名称和 HTTPS 来源链接。
- 明确的 licenseId。
- attribution 署名文本。
- commercialUseAllowed 必须明确为 true。
- shareAlikeRequired 必须明确声明。
- 数据采集日期、城市中心点和输入 CRS。

工具会拒绝未声明商业使用许可、缺少署名或来源不明确的数据。ODbL 等带有数据库共享义务的来源，必须保留其义务和来源链；不得把受约束的数据直接混入不兼容的专有数据库。正式发布前仍需人工进行许可证兼容性审核。

## 4. 运行方式

```bash
node tools/gis/import-city-geojson.js \
  --input ./source/guangfu.geojson \
  --manifest ./source/guangfu-source-manifest.json \
  --output ./build/guangfu-city-local.geojson
```

示例 manifest：

```json
{
  "cityId": "city_guangfu",
  "coordinateSystem": "EPSG:4326",
  "origin": {
    "longitude": 113.2644,
    "latitude": 23.1291
  },
  "source": {
    "name": "在此填写实际数据集名称",
    "url": "https://example.org/dataset",
    "licenseId": "在此填写实际许可证",
    "attribution": "在此填写必须展示的署名",
    "commercialUseAllowed": true,
    "shareAlikeRequired": false,
    "retrievedAt": "YYYY-MM-DD"
  }
}
```

上面的来源信息是格式示例，不代表该 URL 或许可证已经通过审核；实际导入时必须替换为真实来源及经核实的授权。

输出包含转换后的本地坐标 FeatureCollection，以及独立的 `.provenance.json` 来源凭证文件。输出使用原子写入，避免失败时留下半个文件。

## 5. 进入游戏地图的后续处理

导入数据不会直接覆盖当前五城灰盒。必须经过以下步骤：
1. 检查行政区边界、道路连通性、建筑几何和 POI 坐标。
2. 按广府核心可玩范围裁剪；先保持约 2km × 2km 的 4 平方公里连续切片。
3. 把道路中心线拓扑化为节点/边，生成路口、车道、限速、道路等级和导航图。
4. 建筑轮廓生成地块，按楼层/建筑类型补充高度、材质和室内占用率。
5. 行政区、土地利用、水系和 POI 映射到统一地图 schema。
6. 在 Unity 中生成场景灰盒，检查道路与建筑是否重叠、地块是否越界。
7. 通过来源 manifest、导入哈希、版本号和许可证审核后，才允许进入发行资源包。

## 6. 当前边界

- 已有：统一世界地图 Feature 几何结构、五城道路网灰盒、GeoJSON 导入工具、UTM 转换、来源/许可证门槛；地图校验现已检查国家/大洲包含关系、国家边界重叠、一级地区完整覆盖、城市点位归属、五城分区覆盖、道路节点/边连通性、道路长度与建筑地块边界，并有破坏性样例回归测试。
- 未有：实际获得授权的广府源数据、真实道路/建筑/行政区导入、建筑室内建模、真实导航验收。
- 不能以虚构灰盒数据代替真实地理数据验收。地图拓扑校验通过只代表虚构图集和灰盒内部结构自洽，不代表真实地理比例、GIS 来源授权或道路导航已验收。
