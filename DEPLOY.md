# 本番へのデプロイ

`main` にマージすると、CI（テスト・ビルド）が成功したあと自動で本番にデプロイされます。
設定は `.github/workflows/deploy.yml` です。

デプロイされるもの:

- 画面（Firebase Hosting）
- Firestore のセキュリティルール
- Storage のセキュリティルール

Firestore のインデックス（`firestore.indexes.json`）は自動では反映しません。
変更したときは手元で `firebase deploy --only firestore:indexes` を実行してください。

## 進み具合の確認

GitHub の「Actions」タブで、`CI` → `Deploy` の順に動きます。
両方に緑のチェックが付けば本番に反映済みです。赤い×が付いたら、開いてエラーの内容を確認してください。

手動で再デプロイしたいときは、「Actions」→「Deploy」→「Run workflow」を押します。

## 初回の設定（1回だけ）

GitHub に次の2つのシークレットを登録します。
登録先: リポジトリの「Settings」→「Secrets and variables」→「Actions」→「New repository secret」

### 1. DOT_ENV

手元の `.env` の中身をそのまま貼り付けます。Mac なら次のコマンドでクリップボードにコピーできます。

```
pbcopy < .env
```

### 2. FIREBASE_SERVICE_ACCOUNT

デプロイ専用のサービスアカウントを作り、そのキー（JSON）を貼り付けます。

1. [Google Cloud コンソールのサービスアカウント画面](https://console.cloud.google.com/iam-admin/serviceaccounts?project=gaptracker-a5fa0) を開き、「サービスアカウントを作成」を押す
2. 名前を `github-deploy` などにして「作成して続行」
3. 次のロールを追加して「完了」
   - Firebase 管理者
   - API キー閲覧者
   - Service Usage コンシューマー
4. 作ったアカウントを開き、「キー」タブ →「キーを追加」→「新しい鍵を作成」→「JSON」
5. ダウンロードされた JSON ファイルの中身をすべて貼り付ける（Mac なら `pbcopy < ダウンロードしたファイル.json`）
6. 貼り付け終わったら、ダウンロードした JSON ファイルはパソコンから削除する

キーは本番を書き換えられる鍵です。他の人に送ったり、リポジトリに置いたりしないでください。

### 3. production 環境（任意）

ワークフローは `production` という環境で動きます。
「Settings」→「Environments」で `production` を開き、「Required reviewers」に自分を入れると、
デプロイの前に毎回承認ボタンを押す運用にできます。何も設定しなければ自動で進みます。
