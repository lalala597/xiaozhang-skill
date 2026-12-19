# 小张创作台

把昨天跟 AI 聊过的话、今天读到的一段文字，放到同一张无限画板上。自己挪卡片、画线、写下关系，再看着图写文章。

**[下载电脑版 ZIP · 1.0.1](https://raw.githubusercontent.com/lalala597/xiaozhang-skill/b08da1991c405f4245977ffc7efd3b12578b3441/downloads/Xiaozhang-Studio.zip)**　·　**[下载安卓平板 APK · 1.0.1](https://raw.githubusercontent.com/lalala597/xiaozhang-skill/b08da1991c405f4245977ffc7efd3b12578b3441/downloads/Xiaozhang-Studio.apk)**　·　[校验值](downloads/SHA256SUMS)

![在画板上整理思路](preview.jpg)

## 先试一张卡

**电脑**　装好 Python 3.9 或更高版本，完整解压 ZIP，在解压后的文件夹里打开终端。macOS 和 Linux 运行 `python3 start.py`，Windows 运行 `py start.py`。浏览器会打开本机页面，使用时保持终端开着。按 Ctrl+C 停止。

**平板**　Android 9 及以上，可单独安装使用。点「画画」开始手写，右上角「…」可导入、导出画板。压感和快写效果取决于设备、笔和系统 WebView 版本。公开版包名为 `cn.xiaozhang.studio`。

第一次打开是一张空画板。电脑版点「五天全景」，点底部的加号「补一句」，贴到画板。要看着图写文章，就点「写作」。

## 用自己的材料

- **聊天**　关闭之前的服务，再运行 `python3 start.py --codex --claude`。可以只开其中一个。读取本机 Codex 和 Claude Code 的 JSONL 对话文件，在「五天全景」里找回原话。只读本地留存的对话，范围受文件格式和存档情况影响。
- **阅读**　点「阅读 → 我关注的 → 刷新」。默认只在手动刷新时请求公开订阅，可在「订阅设置」暂停来源。在用户主目录下的 `.xiaozhang-studio/feeds.json` 可以改订阅。每行按作者、平台、HTTPS 订阅地址、分类排列。
- **跨平台**　例如已经有陶哲轩的博客订阅，想把另一个平台上保存的访谈一起读，可将有权使用的文字放入 `.xiaozhang-studio/clippings/陶哲轩/访谈.txt`。首行写标题，下面放正文，保存为 UTF-8。重新打开阅读列表，点击作者名字就能看见两种来源。X 上的短帖和长文也可这样导入。公开版不代登录平台或自动抓取 X。
- **存档**　电脑数据在 `~/.xiaozhang-studio`，平板数据在应用内部。卸载前请先导出画板。公开包不含作者聊天、读本、稿件、模型账号或私有 AI 服务。个人版演示中的自动翻译、私人群聊和 DSH 不随包分发。

## 两台设备同步（可选）

建议先备份两端画板。也可以只用「导出画板副本」和「导入到旁边」手动传递。

1. 电脑和平板接入同一可信局域网或自己的虚拟专网。电脑需要 OpenSSL。在上面的启动命令末尾加 `--share 电脑的内网IPv4地址`，只在所选地址上开启配对接口。单独的 `start.py` 只监听本机。
2. 把终端提示的 `private/pair.json` 私下传给自己的平板。平板点「… → 导入画板或配对文件」，核对地址并确认配对。彻底退出应用再启动。配对后电脑需保持运行且该地址可达，使用 TCP 19386。出门在外需自己配置可达的专网。
3. 先试一张空白画板，确认两边都能看到修改，再放正式内容。电脑上启用了哪些聊天来源，配对平板就能读取哪些来源。配对文件相当于访问凭据，持有者能读写画板和稿件。不要公开、上传或转发。关闭电脑端进程即可停止连接。

## 从源码构建

该项目独立存放在 `studio` 分支。电脑版已有构建好的前端文件，直接启动即可。需要修改时，安装 Node.js 22.12+，在 `ui` 下运行 `npm ci` 和 `npm run build`。

Android 构建使用 JDK 21、Android SDK 36 和 Bash。设置 `JAVA_HOME`、`ANDROID_JAR`（指向 android.jar）、`BUILD_TOOLS`（指向构建工具目录），以及自己的 `KEYSTORE` 和 `PASSFILE`（签名密码文件）。签名材料放在仓库外。运行 `bash build.sh`。

本次公开源码和安装包供个人测试。第三方组件许可见 [NOTICES.txt](NOTICES.txt)。
