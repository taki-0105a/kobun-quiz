# 古文文法テスト（ホーム画面アプリ版）

高等学校の国語科（古典文法）で使う四択の文法識別テストです。
ブラウザで開いて、そのままホーム画面に置けます（PWA）。一度開けば、通信のない場所でも解けます。

- 公開先：https://taki-0105a.github.io/kobun-quiz/
- 分野：助動詞の識別／助詞の識別／敬語（種類・敬意の方向・動作主 など）／文学史
- 問題数：851問

## ホーム画面への置き方
- iPhone：Safari で開き、共有ボタン →「ホーム画面に追加」
- Android：Chrome で開き、メニュー →「ホーム画面に追加」（「アプリをインストール」）

## しくみ
- HTML・CSS・JavaScript だけで動きます。サーバには何も送りません
- 間違えた問題は、その端末のブラウザにだけ残り、「苦手な問題」として出題できます
- 選択肢は iOS版 KobunQuiz・Streamlit 版と同じ規則で組みます
  1. 正解
  2. 問題ごとに決めた紛らわしい誤答（`requiredDistractors`）
  3. 同じ小分類・同じ見た目の語が実際に取りうる解答から補充（本文を読まずに消去できないようにするため）

## 問題データ
`questions.json` は iOS版 `KobunQuiz/Resources/questions.json` の写しです。問題を直したら、iOS版で監査（`Tools/audit_questions.py`）を通してから、このファイルと Streamlit 版の `questions.json` に写します。

```
cp ~/KobunQuiz/KobunQuiz/Resources/questions.json ~/KobunQuiz/kobun-quiz-app/questions.json
```

問題を写したら `sw.js` の `VERSION` を上げなくても、問題データは通信できるときに最新を取りに行きます。画面の部品（HTML・CSS・JS）を変えたときは `VERSION` を上げます。

## デザイン
`DESIGN.md` に従います。
