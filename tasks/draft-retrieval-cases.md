# 30 retrieval cases

[Plan A](plan-tutor-explanations.md#small-retrieval-eval) · **Confirmed 2026-12-22.** Data file: [cases.json](../qa/evals/retrieval/cases.json). All questions and notes are made up. Nothing here comes from her records.

Each case asks one thing: for this question, which notes should reach the explanation? The search sees the subject, the question and the skill. It never sees the “right note” column.

## Four judgement calls

They decide what the search is tuned towards.

| Case | My choice | The other view |
|---|---|---|
| 2 | A story problem with 9 + 6 gets 凑十法 | Story problems should only get story-problem notes |
| 16 | “多几朵” with 12 − 8 gets two notes: how to compare, and 破十法 | One note is enough |
| 23 | 45 + 20 gets nothing | 凑十法 is close enough to help |
| 24 | 6 + 3 gets nothing, because it does not pass ten | 凑十法 is an addition note, so include it |

## The 15 notes

| ID | Subject | Topic | Note | 易错点 |
|---|---|---|---|---|
| M1 | Maths | 凑十法 | 看大数，分小数，先凑成十。9 + 4：把 4 分成 1 和 3，9 + 1 = 10，10 + 3 = 13 | 忘记加剩下的数 |
| M2 | Maths | 破十法 | 个位不够减，先用 10 减。13 − 9：把 13 分成 10 和 3，10 − 9 = 1，1 + 3 = 4 | 最后一步是加，不是减 |
| M3 | Maths | 比大小 | 先算出两边各是多少，再比。开口朝着大数 | 没有算就直接比 |
| M4 | Maths | 整时和半时 | 分针指 12 是几时，分针指 6 是几时半 | 半时的时针在两个数中间，容易读成后一个数 |
| M5 | Maths | 谁比谁多几 | 一个对一个排好，多出来的就是答案。用大数减小数 | 看到“多”就用加法 |
| M6 | Maths | 十几的组成 | 十几就是 1 个十和几个一。1 个十和 4 个一是 14 | 把 14 写成 41 |
| C1 | 语文 | 标声调 | 有 a 标在 a 上，没有 a 找 o 和 e，i 和 u 在一起标在后面 | iu 和 ui 标错位置 |
| C2 | 语文 | 整体认读音节 | 不用拼，直接读出来：zhi chi shi ri zi ci si yi wu yu ye yue yuan yin yun ying | 把 yuan 拆开拼 |
| C3 | 语文 | 量词 | 一只鸟，一条鱼，一棵树，一朵花，一条小船 | 什么都说“一个” |
| C4 | 语文 | 反义词 | 意思相反的一对词：大和小，多和少，上和下 | 写成意思相近的词 |
| C5 | 语文 | 平舌音和翘舌音 | z c s 舌头放平，zh ch sh r 舌头翘起来 | s 和 sh 分不清 |
| E1 | English | am, is, are | I am. He, she, it is. We, you, they are | Says “they is” |
| E2 | English | a and an | Use an before a, e, i, o, u sounds: an apple, an egg. Use a before the others | Says “a apple” |
| E3 | English | Short a | The letter a says /æ/ in cat, hat, bag | Mixes it up with e in bed |
| E4 | English | his and her | A boy: his. A girl: her | Uses his for a girl |

## The 30 cases

**Set:** *Tune* cases choose the search settings. *Final* cases are used once, for the final check. The person or agent tuning the search must not use them before that.

### One right note (14)

| # | Subject | Question | Skill | Set | Right note |
|---|---|---|---|---|---|
| 1 | Maths | 8 + 5 = （ ） | 20以内的进位加法 | Tune | M1 凑十法 |
| 2 | Maths | 小猫钓了 9 条鱼，小狗钓了 6 条鱼，一共钓了多少条？ | 解决问题（应用题） | Final | M1 凑十法 |
| 3 | Maths | 14 − 8 = （ ） | 20以内的退位减法 | Tune | M2 破十法 |
| 4 | Maths | 分针指着 6，时针在 3 和 4 中间。现在是什么时间？ | 认识钟表 | Final | M4 整时和半时 |
| 5 | Maths | 小红有 8 朵花，小明有 5 朵花。小红比小明多几朵？ | 解决问题（应用题） | Tune | M5 谁比谁多几 |
| 6 | Maths | 1 个十和 6 个一合起来是（ ） | 11～20的认识 | Tune | M6 十几的组成 |
| 7 | Maths | 5 + 3 ○ 9 | 比大小（>、<、=） | Tune | M3 比大小 |
| 8 | 语文 | 给音节加上声调：xiao niao（小鸟） | 声调 | Tune | C1 标声调 |
| 9 | 语文 | 选一选：一（ ）小狗。只／棵／朵 | 量词 | Final | C3 量词 |
| 10 | 语文 | 写出意思相反的词：高 —（ ） | 反义词 | Tune | C4 反义词 |
| 11 | 语文 | 哪个音节要直接读，不能拆开拼？yuan、hua、ting | 整体认读音节 | Tune | C2 整体认读音节 |
| 12 | English | They ____ my friends. (am / is / are) | 常用词 Sight words | Final | E1 am, is, are |
| 13 | English | This is ____ orange. (a / an) | 常用词 Sight words | Tune | E2 a and an |
| 14 | English | Write the missing letter: c _ t (picture of a cat) | 自然拼读 Phonics | Tune | E3 Short a |

### Two right notes (4)

| # | Subject | Question | Skill | Set | Right notes |
|---|---|---|---|---|---|
| 15 | Maths | 16 − 8 ○ 9 | 比大小（>、<、=） | Tune | M3 比大小, M2 破十法 |
| 16 | Maths | 小红有 12 朵花，小明有 8 朵花。小红比小明多几朵？ | 解决问题（应用题） | Tune | M5 谁比谁多几, M2 破十法 |
| 17 | Maths | 9 + 4 ○ 12 | 比大小（>、<、=） | Final | M3 比大小, M1 凑十法 |
| 18 | English | She ____ my sister. (is / are) This is ____ bag. (his / her) | 常用词 Sight words | Tune | E1 am, is, are, and E4 his and her |

### Similar notes (4)

| # | Subject | Question | Skill | Set | Right note | Must not get |
|---|---|---|---|---|---|---|
| 19 | Maths | 16 − 8 = （ ） | 20以内的退位减法 | Tune | M2 破十法 | M1 凑十法 |
| 20 | Maths | 哥哥有 8 本书，又买来 6 本。现在有多少本？ | 解决问题（应用题） | Final | M1 凑十法 | M5 谁比谁多几 |
| 21 | 语文 | 圈出翘舌音的字：四、草、虫 | 汉语拼音（声母韵母） | Tune | C5 平舌音和翘舌音 | C2 整体认读音节 |
| 22 | English | Tom has a bike. ____ bike is blue. (His / Her) | 常用词 Sight words | Final | E4 his and her | E1 am, is, are |

### No right note (8)

| # | Subject | Question | Skill | Set | Right note |
|---|---|---|---|---|---|
| 23 | Maths | 45 + 20 = （ ） | 100以内的加减法 | Tune | none |
| 24 | Maths | 6 + 3 = （ ） | 6～10的认识和加减法 | Final | none |
| 25 | Maths | 1 元 = （ ）角 | 认识人民币 | Tune | none |
| 26 | Maths | 图中有几个三角形？ | 认识图形 | Tune | none |
| 27 | 语文 | “明”字的偏旁是（ ） | 偏旁部首 | Final | none |
| 28 | 语文 | 把句子写完整：春天来了，（ ）。 | 句子 | Tune | none |
| 29 | English | What colour is the banana? | 颜色 Colours | Tune | none |
| 30 | English | “Good morning!” Your answer: ____ | 问候 Greetings | Final | none |

## Next

Today's behaviour is [scored](plan-tutor-explanations.md#small-retrieval-eval). Build the search and tune it on the 20 Tune cases only, then run the 10 Final cases once.
