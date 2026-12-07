# 知生 CampusCue

**面向高校辅导员的本地优先学生工作台。**

知生 CampusCue 将学生档案、班级照片墙、信息导入、认人挑战、风险预警、谈心谈话和待办中心整合到一个桌面应用中。业务数据、照片、偏好和操作日志均保存到本机文件，关闭程序或电脑后仍可继续使用。

当前版本：**1.0.0.3**。界面标题不再显示英文小字；Windows 桌面版可在「系统设置 → 关于」的版本号旁检查更新。

## 界面预览

以下是 Windows 桌面版的实拍截图，使用软件自带的虚构示例资料。点击功能截图可查看原图。

### 工作台首页

![知生 CampusCue 工作台首页](docs/screenshots/desktop-preview.png)

### 学生管理

| 学生总览 | 班级照片墙 |
| --- | --- |
| [![学生总览：按班级筛选与查看学生档案](docs/screenshots/student-overview.png)](docs/screenshots/student-overview.png) | [![班级照片墙：浏览示例头像与学生信息卡片](docs/screenshots/class-photo-wall.png)](docs/screenshots/class-photo-wall.png) |
| 搜索和筛选学生，维护标签、班委职务及档案字段。 | 按班级浏览照片和信息卡片，自定义显示字段。 |

| 认人挑战 | 信息一键导入 |
| --- | --- |
| [![认人挑战：配置挑战范围与抽取人数](docs/screenshots/recognition-challenge.png)](docs/screenshots/recognition-challenge.png) | [![学生信息导入：标准模板与导入向导](docs/screenshots/student-import.png)](docs/screenshots/student-import.png) |
| 按班级或年级练习，也可以指定随机挑战人数。 | 通过模板和向导完成字段映射、校验与批量入库。 |

### 学生日常事务

| 风险预警 | 待办中心 |
| --- | --- |
| [![风险预警：查看风险等级与处置状态](docs/screenshots/risk-alerts.png)](docs/screenshots/risk-alerts.png) | [![待办中心：筛选任务与查看处理进度](docs/screenshots/todo-center.png)](docs/screenshots/todo-center.png) |
| 查看风险等级和处置进度，跟踪核验、协同与复盘。 | 按状态、优先级和来源筛选事务，记录处理结果。 |

### 数据看板

[![数据看板：工作进展、班级对比和风险处置](docs/screenshots/analytics.png)](docs/screenshots/analytics.png)

## 主要功能

- **学生总览**：搜索筛选、分页、批量操作、完整字段列设置、保存筛选群组、安全删除、标签与班委职务维护。
- **班级照片墙**：自定义班级、照片卡片信息配置、缺失照片补录、批量维护、打印与导出。
- **认人挑战**：支持随机人数、全班、全年级和自选班级；可自定义标签、班委职务与挑战范围。
- **信息一键导入**：支持 XLSX、XLS、CSV，提供 25 个字段映射、异常修正、重复提醒、批次撤销和缺失班级自动创建。
- **照片批量维护**：支持多图或 ZIP，按姓名、学号、身份证号匹配，保存前预览确认。
- **风险预警**：风险建立、核验、处置、协同、复盘和误报流程；所有状态均支持安全删除与审计留痕。
- **谈心谈话与待办中心**：谈话记录、回访任务、处理结果、已完成事项查看编辑和安全删除。
- **数据看板**：辅导员与学院管理者演示视图、趋势、班级对比、风险处置和导入质量分析。
- **系统设置**：角色切换、个人资料、使用偏好、文件保存状态、完整备份恢复、演示数据重置和审计日志导出。
- **关于板块**：查看详细版本、应用标识、Electron、Chromium、Node.js、架构和数据目录。

## Windows 桌面版

桌面版无需安装 Node.js，适合个人办公电脑使用。

### 安装版

运行：

```text
CampusCue-1.0.0.3-x64-nsis.exe
```

默认安装目录使用英文名称 `CampusCue`。从旧品牌首次切换时，Windows 会把 CampusCue 识别为新应用，不会覆盖旧版；请先退出旧版并导出完整备份，再安装 CampusCue。确认新版本的数据无误后，可选择卸载旧程序。未来 CampusCue 版本保留应用标识 `com.campuscue.desktop`，用于原地升级。

### 免安装版

将：

```text
CampusCue-1.0.0.3-x64-portable.zip
```

完整解压到固定文件夹，双击 `Start CampusCue.bat` 或 `CampusCue.exe` 即可运行。

### 软件更新

从 1.0.0.3 开始，Windows 桌面版启动后会检查 GitHub 正式发布，也可在「系统设置 → 关于」的版本号旁手动检查。Windows x64 的当前用户安装版发现可验证的新版后，点击更新会下载并校验安装包，再保存本地数据、退出并原地安装。无法确认安装目录或保护本地数据时，不会启动安装。全局安装版和免安装版提示前往发布页下载；免安装版请解压到新目录。旧版本没有更新入口，需要手动安装一次支持更新的版本。

### 数据位置

Windows 桌面版数据统一保存在：

```text
%LOCALAPPDATA%\CampusCue\Cache\data\
```

程序与数据相互独立。卸载或覆盖升级不会主动删除业务数据；设置页可一键打开当前数据目录。旧版“大学辅导员工具”的已知缓存目录会在首次启动时复制迁移到新位置，并保留旧副本。

### 测试数据与隐私

两种分发包均不包含真实学生资料、上传照片、偏好和操作日志。在没有现有数据或可迁移旧缓存的电脑上，首次启动只会生成“测试管理员”和“测试学生01—24”等虚构示例，并显示数据提示。

正式使用前，请通过“系统设置 → 数据与备份”恢复完整备份，或通过信息导入和照片维护录入正式数据。完整备份可能包含身份证号、联系方式和家庭地址等敏感字段，请按学校要求加密存储、限制访问并及时清理。

应用尚未购买商业代码签名证书，Windows 首次运行可能提示“未知发布者”。请仅运行来源可信的安装包，不要随意关闭组织统一部署的安全防护。

## 本地开发

需要 Node.js 20.19+ 或 22.12+。

```bash
npm ci
npm run dev:server    # 终端一：启动文件 API 服务
npm run dev          # 终端二：启动 5173 开发页面
```

日常本地使用：

```bash
npm run build
npm start
```

然后打开 `http://127.0.0.1:4173`。也可以双击项目根目录的 `Start CampusCue.bat`。

不要直接双击 `dist/index.html`，也不要在服务关闭后继续录入。页面底部和“系统设置 → 数据与备份”会显示文件保存状态。

## 构建与测试

```bash
npm run build          # TypeScript 检查并生成 dist/
npm run lint           # 静态检查
npm test               # 前端单元测试
npm run test:server    # 文件存储服务测试
npm run test:updater   # 桌面更新器测试
npm run start:desktop  # 启动 Electron 开发版
```

生成 Windows 安装版和免安装版：

```bash
npm run dist:desktop
```

单独生成免安装版：

```bash
npm run package:portable
```

打包过程会自动检查分发包是否包含 `data/`、状态文件、审计日志或与本机上传照片一致的文件；检查失败会中止打包。正式发布还须将 `release/v<版本号>/CampusCue-update.json` 与同次构建的安装版、免安装版一起上传。清单由发布账户在 Windows 下签署；私钥只保存在该账户的本机加密存储中，不能提交到仓库。没有匹配的签名清单时，客户端不会自动运行安装包。此签名用于软件内的更新验证，不等同于 Windows 代码签名。

## 版本与发布包保留

- `package.json` 使用标准语义化版本 `1.0.0`，保证 npm 和构建工具兼容。
- `build.buildVersion` 使用 Windows 显示版本 `1.0.0.3`，界面、安装包和免安装包均展示该版本。
- **每个版本独立发布。** 每次软件更新先在本地完成构建、运行验证和隐私检查，再创建新的版本标签和独立的 [GitHub Release](https://github.com/Tactical-Master/CampusCue/releases)，上传文件名带版本号的 Windows 安装版和免安装版。
- **历史版本全部保留。** 不删除历史 Release，也不删除或覆盖其中的安装版、免安装版；不使用 `--clobber` 替换已发布附件。本地打包脚本遇到同名文件会停止，历史安装包保存在 `release/archive/`，不随源码提交。
- **每版写明实际变化。** 发布说明按需列出「新增功能」「改进」「修复」，说明相较上一版本改了什么；安装或升级有注意事项时单独说明。首版没有可对比的历史版本，只列当时已支持的功能。
- 仅修改 README 或截图时，只同步文档，不重新打包、不创建新的软件 Release。

## 本地文件结构

开发版使用项目下的 `data/`；Windows 桌面版使用独立缓存数据目录，结构相同：

```text
data/
├── state.json              # 学生、班级、风险、谈话、待办、批次与审计记录
├── state.json.bak          # 上一次状态快照
├── preferences.json        # 表格、照片墙和使用偏好
├── audit.jsonl             # 持续追加的完整操作日志
└── photos/
    ├── manifest.json       # 学号与照片文件对应关系
    └── <安全文件名>         # 上传照片
```

写入采用临时文件后原子替换，并保留上一份 `.bak` 快照。多个窗口同时修改时，旧版本提交会收到冲突提示，避免静默覆盖。

## 技术栈

- React 19、TypeScript、Vite
- Electron 桌面容器与自定义 Windows 窗口
- Node.js 本机文件服务
- JSON 状态文件、原子写入、追加式审计日志
- JSZip 完整备份与恢复
- Vitest、Node.js 内置测试、oxlint
- Playwright Core Electron 冒烟测试

## 项目结构

```text
CampusCue/
├── electron/          # Electron 主进程、preload 与桌面能力
├── server/            # 本机文件 API、存储与照片服务
├── src/               # React 页面、组件、状态和业务引擎
├── scripts/           # 打包、隐私检查和 Electron 冒烟测试
├── public/            # 图标与虚构测试头像
├── docs/screenshots/  # README 与发布用界面截图
├── build/             # 应用图标与图标生成脚本
└── release/           # 本机生成的安装包，不提交到源码仓库
```

## 生产环境边界

当前版本定位为**本机单用户工作台**，服务仅监听 `127.0.0.1`，不提供真实身份认证。角色权限用于本地工作流演示，不替代学校统一身份认证与正式服务端授权。

如需多用户、云端同步或正式部署，仍需接入统一身份认证、服务端权限校验、数据库、受控文件存储和不可篡改审计系统。

## 版权与商业使用

知生 CampusCue 保留所有权利，不以开源许可证发布。未经权利人事先书面许可，不得销售、收费分发、用于付费服务或以其他方式利用本软件获利。获得仓库访问权限不代表获得商业使用许可。详见 [版权声明](LICENSE)；第三方依赖仍遵循各自的许可证。
