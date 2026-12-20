# Physics TeachOS（物理教学管理与精准备课反馈系统）

面向 **初中物理 + 高中物理** 的本地化教学闭环系统，原生支持 **6人小班模式** 与 **1v1 定制辅导**，采用 **手机扫码极速采集 + 本地 SQLite 存储 + 反重力（Antigravity）直连分析 + 多格式交付（A4 双版 PDF / 手机竖版长图 PNG / 微信文案）**。

## 快速启动

```bash
cd ~/Projects/physics-teach-os
./start.sh
```
或者直接双击 Finder 中的 `启动物理教学系统.command`。

启动后：
- **电脑教研工作台**：`http://localhost:3860`
- **手机极速采集端**：点击网页右上角「手机扫码采集」，同一 Wi-Fi 下用微信/相机扫码直连 `http://<本机局域网IP>:3860/m`（免装 App）
- **外出离线收件箱**：将手机拍的试卷/答题卡通过 AirDrop 拖入 `data/inbox/`，首页会自动识别并支持一键归档

## 反重力（Antigravity）直连分析工作流

1. 手机扫码拍下空白原卷和学生答题卡，点击 **「加入待反重力分析队列」**（或在电脑端考试中心点击 **「交给反重力分析」**）。
2. 复制系统生成的指令，发送给 Antigravity（或直接说：“帮我分析今天手机上传的物理答题卡”）。
3. Antigravity 自动启用全局技能 `teachos-analyst`，调用 `bin/teachos-cli.mjs` 读取高清原图、历史薄弱项与标准物理知识树，完成诊断、课纲设计与家长反馈，并校验写回本地 `data/teachos.db`。
4. 刷新网页，**6人小班共性/个性矩阵、个人知识点薄弱热力图、课程规划与反馈单**全部自动就绪。
5. 备课完成后，可直接导出学生版/教师版 A4 PDF，或一键复制联动指令调用 `physics-handout-publisher` 生成带纯黑白 SVG 物理情景图的出版级双版讲义。

## CLI 常用命令

```bash
# 查看待反重力分析队列
node bin/teachos-cli.mjs queue

# 导出某次分析任务的完整上下文包
node bin/teachos-cli.mjs bundle --job JOB-20261220-001

# 将分析结果 JSON 校验并写回 SQLite
node bin/teachos-cli.mjs import-analysis --job JOB-20261220-001 --file /tmp/result.json

# 重置/灌入演示数据（6人高一物理小班 + 初三1v1学生）
node bin/teachos-cli.mjs seed-demo --force
```
