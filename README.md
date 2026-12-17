# node-test
nodejs test demos

平时写的一些nodejs的小demo，不定时更新：

## 在线预览

 - websocket: http://demo.wanghx.cn/wsindex
 - 普通上传：http://demo.wanghx.cn/uindex
 - 移动端图片上传：http://demo.wanghx.cn/uindex_2
 - pjax：http://demo.wanghx.cn/pjax/pjax1.html
 - 爬虫：http://demo.wanghx.cn/creeper
 - bigpipe：http://demo.wanghx.cn/bigpipe

## 本地

```bash
// 开发
$ npm run dev

// fork
$ npm run start
```

## 文件地址

[co函数简易实现](https://github.com/whxaxes/node-test/blob/master/other/myco.js)

[koa中间件简易实现](https://github.com/whxaxes/node-test/blob/master/other/mykoa.js)

[koa中间件实现_2](https://github.com/whxaxes/node-test/blob/master/other/mykoa_2.js)

[bigpipe测试](https://github.com/whxaxes/node-test/tree/master/server/bigpipe)

[简易爬虫](https://github.com/whxaxes/node-test/tree/master/server/creeper)

[pushState + ajax = pjax](https://github.com/whxaxes/node-test/tree/master/server/pjax)

[图片上传预览及文件上传](https://github.com/whxaxes/node-test/tree/master/server/upload)

[移动端图片压缩上传demo](https://github.com/whxaxes/node-test/tree/master/server/upload/index_2.html)

[websocket实现，数据收发帧解析](https://github.com/whxaxes/node-test/tree/master/server/websocket)

## 银行版研发项目管理系统（阶段 1）前端

本仓库新增独立前端子工程 [`bank-rd-pms/`](bank-rd-pms/README.md)（React + TypeScript + Vite），用于演示银行版研发项目管理系统的阶段 1 前端能力。该子工程与旧示例隔离，不依赖根目录 `package.json` 与旧依赖，既有示例文件保持不变。

```bash
cd bank-rd-pms
npm ci
npm run dev      # 本地开发，默认 http://127.0.0.1:5173
npm run build    # 类型检查 + 生产构建
npm run preview  # 预览构建产物
npm run test     # Vitest + React Testing Library 自动化测试
npm run typecheck
```

详细说明见 [bank-rd-pms/README.md](bank-rd-pms/README.md)。演示环境仅使用合成数据，前端守卫与 Mock 校验不构成生产级安全控制。
