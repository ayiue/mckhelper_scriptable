# 马池口助手 · Scriptable

在 iPhone 或 iPad 上查询北大班车、预约座位和出示乘车码。当前版本为 **1.1.8**。

## 安装

1. 在 iPhone 或 iPad 上安装 [Scriptable](https://scriptable.app/)。
2. 下载 [Marchkov.js](https://raw.githubusercontent.com/ayiue/mckhelper_scriptable/main/Marchkov.js)，保存到 iCloud Drive 的 `Scriptable` 文件夹。也可以在 Scriptable 中新建脚本，将下载文件的全部内容粘贴进去并保存。
3. 运行脚本，选择“附近班次”或“按日期查询”。首次登录时输入学号或工号及 IAAA 密码，按页面提示完成验证。
4. 选择班次，核对线路、日期和发车时间，点击“确认预约”。预约成功后即可出示乘车码。

更新时替换同一份脚本即可。登录信息保存在 iOS Keychain 中。

## 查询、取码和取消

| 入口 | 用法 |
| --- | --- |
| 附近班次 | 查看过去 10 分钟至未来 60 分钟内各方向的班次和余票。所有时间均为北京时间。 |
| 按日期查询 | 输入 `YYYY-MM-DD`，查看指定日期尚未发车的班次。可预约日期和余票以校方系统为准。 |
| 我的预约 | 选择已有预约，出示或重新获取乘车码，也可以在核对班次后取消预约。 |
| 待核实提交 | 预约提交时若网络中断，先查看“我的预约”和校方记录。确认没有这笔预约后，可在此解除该班次的重复提交保护。 |

对于北京时间当天刚发车、且发车时间在过去 10 分钟内的班次，可按提示获取临时码。能否凭临时码乘车以校方规则为准。

出示二维码时，脚本会调高屏幕亮度，收起后恢复原亮度。如果开启了 iOS 的“降低白点”且码面偏暗，可以在二维码页面点“关闭 HDR”，切换至普通白底。

## 快捷指令和小组件

在快捷指令中添加 **Scriptable → 运行脚本（Run Script）**，选中保存的脚本，参数留空。如果菜单或二维码在快捷指令中显示异常，可以启用“在 App 中运行”，或使用“打开 URL”动作打开 `scriptable:///run?scriptName=Marchkov`。将 `Marchkov` 替换为实际脚本名称，名称中的中文或空格需进行 URL 编码。

也可以将脚本设为 Scriptable 小组件，轻点“点击查询班次”进入首页。

## 登录与排障

- IAAA 二次验证：**短信验证码（SMS）已实测可用**。在本脚本和 IAAA 官方登录页面都遇到过动态口令（TOTP）验证失败的情况，原因仍待排查。遇到此问题时，如果页面提供短信选项，可以改用短信验证码完成登录。
- 账号、密码和会话 Cookie 保存在 Scriptable 的 Keychain 中。会话到期后，脚本会使用已保存的密码重新认证。使用“重新登录 / 更换账号”可切换账号，“清除登录信息”可移除本机保存的凭据。
- 如果 IAAA 提示图形验证码（`E03`），请在校方 IAAA 页面完成验证后重试。访问预约系统需要校园网络权限时，请使用平时访问该系统的网络环境。
- 如果预约成功后取码失败，可从“我的预约”重新取码。取消预约时若网络中断，可刷新“我的预约”核实结果。
- 如遇空白页，请先更新脚本。反馈问题时可附启动方式和诊断代码：`UI-BOOT` 对应页面初始化，`UI-RENDER` 对应页面绘制，`UI-BRIDGE` 对应点击事件传递。

## 本地开发

使用 Node.js 20 或更高版本。业务逻辑在 `src/marchkov.js`，界面在 `src/ui.html`。修改源码后运行：

```sh
npm ci
npm run check
```

`npm run check` 生成手机端使用的 `Marchkov.js` 和许可证汇总 `LICENSES.txt`，并运行离线测试。单独构建可用 `npm run build`，单独测试可用 `npm test`。分发脚本时请一并附上 [LICENSES.txt](LICENSES.txt)。

## 参考来源与许可

- [liboyu02/3-2-1-Marchkov](https://github.com/liboyu02/3-2-1-Marchkov/tree/a239dad62046769abaeb638e7cdda265a8fb6f66)：原版附近班次和取码流程。保留其 MIT 许可证于 `LICENSE`。
- [Marchkov-Helper 认证说明](https://github.com/VariantConst/Marchkov-Helper/blob/7ddc6ba4c41826c97c628ed9130fa70b0696c3a1/docs/authentication.md)、[认证服务](https://github.com/VariantConst/Marchkov-Helper/blob/7ddc6ba4c41826c97c628ed9130fa70b0696c3a1/lib/services/auth_service.dart)和[预约服务](https://github.com/VariantConst/Marchkov-Helper/blob/7ddc6ba4c41826c97c628ed9130fa70b0696c3a1/lib/services/reservation_service.dart)：新版认证步骤及 API 参数。
- [Scriptable Request](https://scriptable.app/docs/reference/request/)、[Keychain](https://scriptable.app/docs/reference/keychain/)、[WebView](https://scriptable.app/docs/reference/webview/)：运行时接口。
- [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator/tree/83b7e8fe3fddd3b0368dbafd6ce56995bd25e3c8)，MIT，见 `vendor/qrcode.LICENSE`。
- [JSEncrypt 3.5.4](https://github.com/travist/jsencrypt/tree/a0ae319f4011d90ec7dc15192c0f7be1f3946ee0)，及其内置组件许可证，见 `vendor/jsencrypt.LICENSE.txt`。
