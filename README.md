# Framecut 审片台

在 Apple 芯片 Mac 上双击 **Framecut.app**。内置样片《After Hours》有四个镜头和原创合成音轨。也可以用浏览器打开 **ui/index.html** 先体验样片，浏览器中的修改会单独保存。

## Windows 体验版

Windows 10/11 x64 用户解压 **Framecut-Windows-x64.zip** 后，双击 **Framecut.exe**。工作台在默认浏览器中打开，使用期间保留本机服务窗口。Windows 版通过系统文件对话框导入与保存，以资源管理器显示投稿素材。

完整工作台需要 Python 3.9 或更高版本，媒体处理还需要 FFmpeg 和 ffprobe。压缩包内的 **Install-dependencies.cmd** 可通过 WinGet 安装这两项依赖。使用 Codex 剪辑另需已登录的 Windows 版 Codex CLI。桌面工程保存在 `%LOCALAPPDATA%\Framecut\data`。详细步骤和本机自检命令见[Windows 使用说明](native/windows/使用说明.txt)。

## 第一次试剪

1. 播放样片，点右侧审片要求的缩略图试听对应镜头。
2. 暂停并点「圈选批注」，在画面上拖出矩形，写下意见。在「批注」中可定位原镜头，或把意见记为当前账号的偏好。
3. 点「交给 Codex 剪辑」。用「试剪：特写开场」体验本地预设，或输入指令并点「发送给 Codex」，调用本机已登录的 Codex。该操作会把素材抽帧、批注和剪辑要求交给当前模型。预设可离线体验。
4. 「版本 → 查看改动」可以播放前后片段。每版独立保存。也可点「对比开场」试听现有镜头的前 3 秒，或从「微调镜头」调整入点、出点、顺序、字幕和音量。
5. 在「本地工程 → 新建工程」中导入自己的视频，或者继续编辑样片。「导出与发布」可保存带声音的 H.264 MP4。体验版采用 960 × 540、24 fps、16:9 工作画布；竖屏输入会保留比例并补边。

## 从终端剪辑

打开应用右上角「连接 Codex」，复制所示的注册命令。在新的 Codex CLI 会话中输入：

> 用 framecut 读取当前工程和账号偏好，检查标签特写的画面，把它剪成 2 秒开场。保留其他镜头，并把新版本和每条要求对应的镜头交回审片台。

MCP 服务提供 read_project、inspect_frame 和 submit_cut。批注带有镜头 ID、源时间和归一化画面坐标。新剪辑须携带读到的工程修订号，界面会自动读取新版本。移动应用后请重新注册 MCP 路径。

## 发布

在桌面版审核通过后，打开「导出与发布」，勾选目标平台，填写各自的账号备注、标题和正文，再点「生成投稿任务」。同一工程版本只需渲染一次。每个版本的视频和首帧封面保存在应用数据目录的 deliveries 下，点击「查看素材」可在系统文件管理器中找到视频。「复制文案」取出该账号的标题和正文。

- 抖音和快手可直接使用平台官方接口。点击任务的「官方直发」，或用「批量直发」逐个发送。同一平台的多个账号可以分次创建任务。抖音需要已取得 video.create.bind 权限的应用、账号 Open ID 和对应的 Access Token。快手需要 App ID 和具备 user_video_publish 权限的账号 Access Token。请通过自己应用的 OAuth 授权流程获得令牌，令牌仅用于本次操作。账号备注用于本地识别，实际收件账号由官方令牌决定。[抖音视频创建](https://developer.open-douyin.com/docs/resource/zh-CN/dop/develop/openapi/video-management/douyin/create-video/video-create) · [快手视频发布](https://open.kuaishou.com/platformDocs/openAbility/contentManagement/createAVideo)
- 五个平台都可点击「官方后台」自行投稿。小红书、视频号和 B 站使用此方式。在平台确认发布后，回到任务点「登记发布结果」。
- 平台受理后会记录作品 ID。快手可使用有 user_video_info 权限的令牌查询作品状态。抖音可在官方后台核对结果。只重试失败的任务。若投稿回执丢失，先在平台核实是否已有作品，再登记结果。
- 浏览器体验版可以创建本地分发清单，实际导出和投稿使用桌面版。历史工程中已有的旧版发布记录可在发布面板查看。

## 本机运行环境

桌面剪辑、媒体导入和导出使用 Python 3、FFmpeg 和 ffprobe。应用内剪辑还使用已登录的 Codex CLI。应用会查找系统路径、/opt/homebrew/bin 和 /usr/local/bin。工程与代理素材位于 ~/Library/Application Support/Framecut/data。导出的成片保存在用户选择的位置。源码位于本目录，有 Swift 工具链时可运行 tools/build.sh 重建桌面包。

## 参考

本版本独立实现。审片交互参考 OpenFilm 的画面定位和 Cutline 的提案审阅，桌面创作流程参考灵剪。[OpenFilm](https://github.com/openfilm/openfilm) · [Cutline](https://github.com/Aepzie/cutline) · [灵剪](https://github.com/yoqu/lingji-cut)
