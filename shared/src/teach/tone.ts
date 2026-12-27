const scoldingZh = /(?:^|[，,。!?！？\s])笨(?=$|[，,。!?！？\s])|(?:真|太|好|这么|那么)笨|笨蛋|蠢|你(?:怎么|为什么)(?:又|还|老是|总是)?(?:答)?错|你(?:太|真|怎么这么)(?:粗心|马虎)|怎么(?:又|还)不会|这么简单都(?:不会|做错)|说了多少遍|你(?:又|总是|老是)不认真|你怎么不听/i;
const scoldingEn = /\b(?:stupid|dumb|idiot|you(?: are|'re) (?:so |too )?(?:careless|lazy|bad at this)|how (?:could|can) you (?:get|miss) (?:this|that)|wrong again|you never listen)\b/i;

export const scoldsChild = (text: string): boolean => scoldingZh.test(text) || scoldingEn.test(text);
