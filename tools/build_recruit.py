import re, html, unicodedata, os
from pathlib import Path

# 2026-12-13 使用者指示「原本的真誠同行劇本刪除，用外星人全面取代」（按確認修改）：真誠同行＝外星人版內容，
# 一律產出到 recruit/，用真誠同行的播放清單；若熙版劇本停用（備份在試算表「神對話劇本歷史」分頁與 git 歷史）。
ALIEN_MODE = True
OUT = Path(__file__).resolve().parent.parent / "recruit"
OUT.mkdir(exist_ok=True)
SUB = "約 57 秒｜9:16｜固定角色：彥彬、若熙｜場景：咖啡廳窗邊"

# (seconds, kind, speaker, text)  kind: scene | line | caption
EPS = {
 "EP01": ("每天都累到喘不過氣", [
  (4,"line","若熙","「又加班到九點了。」"),
  (6,"line","彥彬","「每天都在趕，換作是我也會累。」"),
  (6,"line","若熙","「工作很穩，可是陪小孩的時間越來越少。」"),
  (5,"line","彥彬","「最讓你難過的，是哪一件事？」"),
  (6,"line","若熙","「小孩說，我都沒去看他的表演。」"),
  (5,"line","彥彬","「如果一年後還是這樣呢？」"),
  (6,"line","若熙","「我不敢想，我會錯過更多。」"),
  (8,"line","彥彬","「如果時間能自己安排，你最想把時間放在哪裡？」"),
  (4,"line","若熙","「放學時，去門口接小孩。」"),
  (7,"line","彥彬","「這就是你想改變的理由。先寫下來，別忘了。」"),
 ]),
 "EP02": ("想答應又猶豫", [
  (4,"line","若熙","「一起經營的事，我想了一週。」"),
  (6,"line","彥彬","「會猶豫很正常，換作是我也會。」"),
  (6,"line","若熙","「我怕做了這件事，少了陪小孩的時間。」"),
  (5,"line","彥彬","「你一週能拿出幾個小時？」"),
  (6,"line","若熙","「晚上小孩睡了以後，大概一小時。」"),
  (5,"line","彥彬","「那就照一小時排，節奏你自己定。」"),
  (6,"line","若熙","「可是我還不清楚，做了會遇到什麼困難。」"),
  (8,"line","彥彬","「給我三十分鐘，把風險講清楚，你再自己判斷。」"),
  (4,"line","若熙","「如果不適合呢？」"),
  (7,"line","彥彬","「不適合就不做。先了解，再評估，最後你自己決定。」"),
 ]),
 "EP03": ("失敗三次還想做", [
  (4,"line","若熙","「聽說你今天失敗三次？」"),
  (6,"line","彥彬","「對，今天分享三次都沒成功，有點失落。」"),
  (6,"line","若熙","「失敗三次，你不會想放棄嗎？」"),
  (5,"line","彥彬","「會難過，但我都記下哪裡沒說好。」"),
  (6,"line","若熙","「記下來，有什麼用？」"),
  (5,"line","彥彬","「下次就知道怎麼說得更好。」"),
  (6,"line","若熙","「失敗這麼多次，為什麼還想做？」"),
  (8,"line","彥彬","「因為我真心喜歡這份事業，喜歡的事才做得久。」"),
  (4,"line","若熙","「那我要怎麼找到喜歡的？」"),
  (7,"line","彥彬","「想想做什麼會忘了時間。喜歡，才撐得下去。」"),
 ]),
 "EP04": ("怕學不會好孤單", [
  (4,"line","若熙","「開始做以後，我學得會嗎？」"),
  (6,"line","彥彬","「會怕很正常，我第一週也什麼都記不住。」"),
  (6,"line","若熙","「卡住的時候，有人可以問嗎？」"),
  (5,"line","彥彬","「有，每天問我一題都可以。」"),
  (6,"line","若熙","「跟人開口，第一句要說什麼？」"),
  (5,"line","彥彬","「有人陪你一起練，不會讓你一個人。」"),
  (6,"line","若熙","「家裡的時間怎麼辦？會影響家人嗎？」"),
  (8,"line","彥彬","「先守住時間、家人和自己，守不住的就不做。」"),
  (4,"line","若熙","「問笨問題也可以嗎？」"),
  (7,"line","彥彬","「沒有笨問題，只有沒問的問題。你最想先問哪一題？」"),
 ]),
 "EP05": ("媽媽一直替我擔心", [
  (4,"line","若熙","「我媽擔心我被騙，怎麼辦？」"),
  (6,"line","彥彬","「家人會擔心很正常，先別急著解釋。」"),
  (6,"line","若熙","「那我第一句要跟她說什麼？」"),
  (5,"line","彥彬","「先問她：您最擔心的是什麼？」"),
  (6,"line","若熙","「她怕我太忙，身體受不了，怎麼回？」"),
  (5,"line","彥彬","「謝謝她關心，答應她不勉強自己。」"),
  (6,"line","若熙","「她又問我，到底為什麼要做？」"),
  (8,"line","彥彬","「跟她說你在乎的：想多陪小孩吃晚飯。」"),
  (4,"line","若熙","「她還是不放心呢？」"),
  (7,"line","彥彬","「那就先不做，等你們都放心再說。你家人也擔心過嗎？」"),
 ]),
 "EP06": ("做到一半想放棄", [
  (4,"line","若熙","「學了三個月還卡住，能放棄嗎？」"),
  (6,"line","彥彬","「想放棄很正常，先別急著決定。」"),
  (6,"line","若熙","「可是我好像一直沒進步，怎麼辦？」"),
  (5,"line","彥彬","「先回頭看，當初為什麼開始。」"),
  (6,"line","若熙","「那我現在還做得到嗎？」"),
  (5,"line","彥彬","「做不做得到不急，先問你還想不想。」"),
  (6,"line","若熙","「如果還是不確定，我該怎麼辦？」"),
  (8,"line","彥彬","「先停一週，好好休息。想清楚了，不做也沒關係。」"),
  (4,"line","若熙","「那這一週，我可以做什麼？」"),
  (7,"line","彥彬","「寫下當初為什麼開始。你最想記得的是哪一句？」"),
 ]),
 "EP07": ("忙到忘了照顧自己", [
  (4,"line","若熙","「最近忙到忘了吃飯，正常嗎？」"),
  (6,"line","彥彬","「很正常，我也曾忙到忘了吃飯。」"),
  (6,"line","若熙","「那你後來怎麼把自己顧好？」"),
  (5,"line","彥彬","「我每天先留半小時給自己。」"),
  (6,"line","若熙","「半小時那麼少，真的有用嗎？」"),
  (5,"line","彥彬","「有用，心穩了，做事才不會亂。」"),
  (6,"line","若熙","「如果事情太多，排不進去呢？」"),
  (8,"line","彥彬","「那就先少做一件。顧好自己，才顧得好家人和想做的事。」"),
  (4,"line","若熙","「少做一件，會不會很內疚？」"),
  (7,"line","彥彬","「你也值得被照顧。你今天留多久給自己？」"),
 ]),
 "EP08": ("下班只剩一小時", [
  (4,"line","若熙","「只有一小時，能經營新事業嗎？」"),
  (6,"line","彥彬","「可以。我剛開始，也是下班後才有一小時。」"),
  (6,"line","若熙","「那一小時，你都先做什麼？」"),
  (5,"line","彥彬","「先學一件事，學會了再做下一件。」"),
  (6,"line","若熙","「可是加班的日子，連一小時都沒有呢？」"),
  (5,"line","彥彬","「那天就休息，不用勉強自己。」"),
  (6,"line","若熙","「進度這麼慢，家人會不會覺得我在浪費時間？」"),
  (8,"line","彥彬","「晚飯照樣陪家人吃，他們看見你沒少陪，就會放心。」"),
  (4,"line","若熙","「這樣慢慢來，真的可以嗎？」"),
  (7,"line","彥彬","「可以，節奏你自己定。明天的一小時，你想先學什麼？」"),
 ]),
}

# 外星人版獨立系列（2026-12-12 使用者指示）：一問一答，外星人提問、彥彬回答，天台面對面。
# EP01 取自原真誠同行 EP08；EP02 起為新集，超前四集。角色與場景依使用者給的參考圖。
ALIEN_DATA = {
 "EP01": ("外星人問我為什麼累", [
  (4,"line","外星人","「地球人為什麼都加班到半夜？」"),
  (6,"line","彥彬","「因為很多人忙到忘了，自己為什麼出發。」"),
  (6,"line","外星人","「那你呢？你為什麼還能笑著工作？」"),
  (5,"line","彥彬","「因為我知道，我在為誰努力。」"),
  (6,"line","外星人","「為誰努力？努力不是為了自己嗎？」"),
  (5,"line","彥彬","「也為了家人，想多陪他們吃晚飯。」"),
  (6,"line","外星人","「那地球人要怎麼找到自己的理由？」"),
  (8,"line","彥彬","「問自己：如果時間能自己安排，最想把時間給誰？」"),
  (4,"line","外星人","「我想給星球的家人，可以嗎？」"),
  (7,"line","彥彬","「可以。這就是你的理由。你最想把時間給誰？」"),
 ]),
 "EP02": ("外星人問我為什麼忙", [
  (4,"line","外星人","「你今天有休息嗎？」"),
  (6,"line","彥彬","「還沒。但我想先回家吃頓飯。」"),
  (6,"line","外星人","「吃飯而已，為什麼要特地回去？」"),
  (5,"line","彥彬","「因為家人在等我，我想陪他們。」"),
  (6,"line","外星人","「那工作呢？工作不會等你嗎？」"),
  (5,"line","彥彬","「工作會等，但小孩長大只有一次。」"),
  (6,"line","外星人","「你怕沒有做完，會被說嗎？」"),
  (8,"line","彥彬","「會怕，但我先排好時間，做完的才算數。」"),
  (4,"line","外星人","「那你會後悔嗎？」"),
  (7,"line","彥彬","「不會，因為我知道，我把時間給了誰。」"),
 ]),
 # 2026-12-15 使用者指示「真誠同行 外星人 對話 也要符合」：EP03 起題材從貪嗔痴慢疑出發（生活說法、不寫具體時間、不寫無關痛癢的題材），感人、能循環。EP03 嗔、EP04 慢、EP05 疑、EP06 貪、EP07 痴、EP08 嗔、EP09 慢，下一集 EP10 寫疑。
 "EP03": ("外星人問我在氣什麼", [
  (4,"line","外星人","「你的臉怎麼紅紅的？」"),
  (6,"line","彥彬","「剛剛在路上，被人插隊還瞪我。」"),
  (6,"line","外星人","「他瞪一下，你就氣到現在嗎？」"),
  (5,"line","彥彬","「對，我回家還把門甩得好大聲。」"),
  (6,"line","外星人","「插隊的人，聽得到你甩門嗎？」"),
  (5,"line","彥彬","「聽不到……只有屋裡的人聽到。」"),
  (6,"line","外星人","「那屋裡的人，做錯什麼了？」"),
  (8,"line","彥彬","「什麼都沒做。孩子還跑來問我：爸爸你還好嗎？」"),
  (4,"line","外星人","「那你要怎麼回答？」"),
  (7,"line","彥彬","「蹲下來抱他說：爸爸臉紅紅，不是在氣你。」"),
 ]),
 "EP04": ("外星人問我服不服氣", [
  (4,"line","外星人","「你怎麼一直說他不懂？」"),
  (6,"line","彥彬","「新來的同事，提案卻比我的先被選上。」"),
  (6,"line","外星人","「他的想法，真的不好嗎？」"),
  (5,"line","彥彬","「其實……還不錯，只是我不服。」"),
  (6,"line","外星人","「你做了好多年，不服什麼？」"),
  (5,"line","彥彬","「不服被一個新人比下去。」"),
  (6,"line","外星人","「我也是新來的，你也會不服我嗎？」"),
  (8,"line","彥彬","「不會。我想起剛進公司時，也有人肯聽我說完。」"),
  (4,"line","外星人","「那明天你要說什麼？」"),
  (7,"line","彥彬","「走過去說：你很懂，換我聽你說完。」"),
 ]),
 "EP05": ("外星人問我信不信他", [
  (4,"line","外星人","「你一直看手機，在等誰？」"),
  (6,"line","彥彬","「老朋友好幾天沒回，是不是討厭我了？」"),
  (6,"line","外星人","「你們吵架了嗎？還是你猜的？」"),
  (5,"line","彥彬","「沒有，可是我一直往壞處想。」"),
  (6,"line","外星人","「往壞處想，你的心會變輕嗎？」"),
  (5,"line","彥彬","「不會，越想越睡不著。」"),
  (6,"line","外星人","「那你為什麼不直接問他？」"),
  (8,"line","彥彬","「怕聽到答案。可是二十年的朋友，值得我先相信。」"),
  (4,"line","外星人","「如果他一直沒回呢？」"),
  (7,"line","彥彬","「沒回也沒關係。我等的不是訊息，是他還好。」"),
 ]),
 "EP06": ("外星人問我夠不夠了", [
  (4,"line","外星人","「你的櫃子怎麼關不起來？」"),
  (6,"line","彥彬","「東西太多了，可是我還想買新的。」"),
  (6,"line","外星人","「上次買的新東西，你用了嗎？」"),
  (5,"line","彥彬","「有些連包裝都還沒拆。」"),
  (6,"line","外星人","「那買的時候，你在開心什麼？」"),
  (5,"line","彥彬","「開心一下下，然後又空空的。」"),
  (6,"line","外星人","「我的星球東西很少，為什麼大家都很開心？」"),
  (8,"line","彥彬","「因為你們有彼此。我缺的不是東西，是有人陪我說話。」"),
  (4,"line","外星人","「我陪你說話，好不好？」"),
  (7,"line","彥彬","「好。櫃子關不起來沒關係，心裡終於不空了。」"),
 ]),
 "EP07": ("外星人問我捨不捨得", [
  (4,"line","外星人","「你怎麼一直摸著這把鑰匙？」"),
  (6,"line","彥彬","「老家要賣了，這是最後一把鑰匙。」"),
  (6,"line","外星人","「房子賣了，裡面的回憶也會被賣掉嗎？」"),
  (5,"line","彥彬","「我怕忘了，媽媽在廚房的樣子。」"),
  (6,"line","外星人","「那媽媽呢？她也捨不得嗎？」"),
  (5,"line","彥彬","「她說房子太大，一個人住好冷清。」"),
  (6,"line","外星人","「所以你抓著的，是房子還是媽媽？」"),
  (8,"line","彥彬","「是媽媽。我守著空房子，卻忘了她一個人在等我。」"),
  (4,"line","外星人","「這把鑰匙，你捨得了嗎？」"),
  (7,"line","彥彬","「捨得了。老家的門關了，媽媽家的門，我常回去敲。」"),
 ]), "EP08": ("外星人問我記不記仇", [
  (4,"line","外星人","「你為什麼把這通來電掛掉？」"),
  (6,"line","彥彬","「是我哥。我們吵架後，好幾年沒說話了。」"),
  (6,"line","外星人","「你們吵了什麼，要氣這麼久？」"),
  (5,"line","彥彬","「他說我不顧家，我記到現在。」"),
  (6,"line","外星人","「他說了幾次？你又想了幾次？」"),
  (5,"line","彥彬","「他說一次……我想了好幾年。」"),
  (6,"line","外星人","「那他為什麼一直打電話給你？」"),
  (8,"line","彥彬","「爸爸說，他每次回家都在問我過得好不好。」"),
  (4,"line","外星人","「他下次打來，你會接嗎？」"),
  (7,"line","彥彬","「會。好幾年沒叫了，接起來先叫一聲：哥。」"),
 ]), "EP09": ("外星人問我認不認錯", [
  (4,"line","外星人","「你為什麼一直站在孩子門外？」"),
  (6,"line","彥彬","「我錯怪他弄壞東西，罵完才知道不是他。」"),
  (6,"line","外星人","「知道錯了，為什麼不進去說？」"),
  (5,"line","彥彬","「我是爸爸，開不了這個口。」"),
  (6,"line","外星人","「當爸爸，就不能說對不起嗎？」"),
  (5,"line","彥彬","「怕說了，他以後不聽我的。」"),
  (6,"line","外星人","「你小時候被冤枉，最想聽到什麼？」"),
  (8,"line","彥彬","「我爸從沒跟我道歉過，我等了好多年，到現在還記得。」"),
  (4,"line","外星人","「他也要等那麼久嗎？」"),
  (7,"line","彥彬","「不要。門外站夠了，我敲門說：爸爸錯了。」"),
 ]), "EP10": ("外星人問我在猜什麼", [
  (4,"line","外星人","「你剛剛為什麼一直回頭看？」"),
  (6,"line","彥彬","「同事在講悄悄話，我一走近就停了。」"),
  (6,"line","外星人","「你覺得，他們在說什麼？」"),
  (5,"line","彥彬","「一定是在說我的壞話。」"),
  (6,"line","外星人","「你有聽到一個字嗎？」"),
  (5,"line","彥彬","「沒有，可是心裡一直卡著。」"),
  (6,"line","外星人","「卡著的時候，你還看得到他們的好嗎？」"),
  (8,"line","彥彬","「上次我生病，就是他們幫我把事情扛下來的。」"),
  (4,"line","外星人","「現在，還覺得是壞話嗎？」"),
  (7,"line","彥彬","「不回頭了。說不定，他們在幫我準備生日。」"),
 ]), "EP11": ("外星人問我滿不滿足", [
  (4,"line","外星人","「你的手機，為什麼一直往下拉？」"),
  (6,"line","彥彬","「我貼了一張照片，想看多少人按讚。」"),
  (6,"line","外星人","「已經有好多讚了，還不夠嗎？」"),
  (5,"line","彥彬","「不夠，別人的都比我多。」"),
  (6,"line","外星人","「多一個讚，你會開心多久？」"),
  (5,"line","彥彬","「幾秒鐘吧，然後又想再刷。」"),
  (6,"line","外星人","「第一個按讚的人，是誰？」"),
  (8,"line","彥彬","「是我媽。她不太會用手機，每次都第一個按。」"),
  (4,"line","外星人","「她還留了什麼話？」"),
  (7,"line","彥彬","「她說：吃飯了沒。這一個讚，就夠了。」"),
 ]), "EP12": ("外星人問我煩不煩", [
  (4,"line","外星人","「你講電話，怎麼突然吼起來？」"),
  (6,"line","彥彬","「我爸一直問同一個問題，我很煩。」"),
  (6,"line","外星人","「他問了什麼，要問那麼多次？」"),
  (5,"line","彥彬","「問我哪天回家，問了三次。」"),
  (6,"line","外星人","「你回答他的時候，他開心嗎？」"),
  (5,"line","彥彬","「我吼完，他就小聲說好。」"),
  (6,"line","外星人","「你小時候，也一直問他問題嗎？」"),
  (8,"line","彥彬","「我問他星星為什麼會亮，他每次都蹲下來答。」"),
  (4,"line","外星人","「他現在問你，是想知道什麼？」"),
  (7,"line","彥彬","「他不是忘了，是太想見我。這次換我蹲下來答。」"),
 ]), "EP13": ("外星人問我停不下來", [
  (4,"line","外星人","「你知道熬夜不好，還在滑？」"),
  (6,"line","彥彬","「一打開就停不下來，怕錯過什麼。」"),
  (6,"line","外星人","「你停不下來，是怕錯過，還是怕無聊？」"),
  (5,"line","彥彬","「怕一個人安靜下來的時候。」"),
  (6,"line","外星人","「安靜下來，你會想到什麼？」"),
  (5,"line","彥彬","「想到白天的事，想到沒說完的話。」"),
  (6,"line","外星人","「明知道越滑越累，你還是拿起手機？」"),
  (8,"line","彥彬","「我知道，可手機裡有人、有聲音，不會只剩我一個。」"),
  (4,"line","外星人","「心裡空的時候，想聽誰？」"),
  (7,"line","彥彬","「想聽的人，我把手機放一邊就找得到。」"),
 ]),
}
ALIEN_META = {
 "EP01": {"story": ("外星人問我為什麼累", "外星人的飛船停在夜晚的頂樓，看著城市燈火好奇地球人為什麼都加班到半夜；彥彬用自己的生活回答：很多人忙到忘了為誰努力，他是為了多陪家人吃晚飯，也教外星人問自己最想把時間給誰。", "如果時間能自己安排，你最想把時間給誰？", "知道為誰努力，累也有方向。", ["用外星人的眼睛，看地球人的累", "知道為誰努力，才笑得出來", "問自己最想把時間給誰"]),
          "tags": ["外星人", "好累", "為誰努力", "陪家人", "人生方向"], "pin": "如果時間能自己安排，你最想把時間給誰？留言告訴我。"},
 "EP02": {"story": ("外星人問我為什麼忙", "外星人看見彥彬還在天台，好奇他為什麼不早點回家；彥彬說想先回家陪家人吃晚飯，工作會等，但小孩長大只有一次。", "工作會等，小孩長大只有一次。", "先為家人留一點時間，工作才有意義。", ["工作會等，陪伴不會等", "做完才算數，不如先排好時間", "問自己最想把時間給誰"]),
          "tags": ["外星人", "陪家人", "時間安排", "生活平衡", "生活"], "pin": "今天你最想早點回家陪誰？留言告訴我。"},
 "EP03": {"story": ("外星人問我在氣什麼", "彥彬在路上被人插隊還被瞪，氣到回家甩門；外星人一題一題問，他發現插隊的人聽不到，聽到的只有屋裡的人，孩子還跑來問爸爸還好嗎，他蹲下來抱住孩子。", "被陌生人惹火，你的氣最後落在誰身上？", "火是外面點的，別燒到家裡的人。", ["被惹火的是路上，受傷的是家裡", "甩門的聲音，只有在乎你的人聽到", "蹲下來抱一下，比解釋更快"]),
          "tags": ["外星人", "生氣", "情緒管理", "親子", "壓力"], "pin": "你也曾把外面的氣帶回家嗎？後來怎麼做？留言告訴我。"},
 "EP04": {"story": ("外星人問我服不服氣", "新來的同事提案比彥彬先被選上，他嘴上說對方不懂，其實是不服被新人比下去；外星人說自己也是新來的，彥彬想起剛進公司時也有人肯聽他說完，決定換他聽新人說完。", "被新人比下去，你服氣嗎？", "肯聽人說完，比贏過人更難得。", ["說別人不懂，常常是自己不服", "想起自己也當過新人", "換我先聽你說完"]),
          "tags": ["外星人", "職場", "同事相處", "不服氣", "人際關係"], "pin": "你剛開始做一件事時，誰肯聽你說完？留言告訴我。"},
 "EP05": {"story": ("外星人問我信不信他", "老朋友好幾天沒回訊息，彥彬一直往壞處想、睡不著；外星人問他為什麼不直接問，他說怕聽到答案，可是二十年的朋友值得先相信；就算還沒回，他等的也不是訊息，是朋友還好。", "朋友沒回你，你會先往哪裡想？", "多年的朋友，值得先相信。", ["沒吵架，是自己往壞處想", "越猜越重，不如直接問", "等的不是訊息，是他還好"]),
          "tags": ["外星人", "想太多", "友情", "沒回訊息", "人際關係"], "pin": "有沒有一個朋友，你好久沒問他最近好嗎？留言告訴我。"},
 "EP06": {"story": ("外星人問我夠不夠了", "彥彬的櫃子塞到關不起來，還是想買新的，有些東西連包裝都沒拆；外星人說他的星球東西很少大家卻很開心，彥彬發現自己缺的不是東西，是有人陪他說話。", "你上次買了沒拆的東西，是什麼？", "缺的不是東西，是有人陪你說話。", ["買的開心只有一下下", "東西越多，心裡越空", "缺的是有人陪你說話"]),
          "tags": ["外星人", "購物", "斷捨離", "心裡空空的", "生活"], "pin": "你覺得自己最缺的，真的是東西嗎？留言告訴我。"},
 "EP07": {"story": ("外星人問我捨不捨得", "老家要賣了，彥彬一直摸著最後一把鑰匙，怕忘了媽媽在廚房的樣子；外星人一題一題問，他發現媽媽早就嫌房子太大、一個人住好冷清，他抓著的不是房子，是媽媽，卻忘了她一個人在等他。", "你有沒有一樣東西，捨不得放手？", "抓著舊房子，不如回去看她。", ["回憶不會跟著房子賣掉", "抓著的是房子，還是人", "老家的門關了，常回媽媽家"]),
          "tags": ["外星人", "捨不得", "放不下", "老家", "想念媽媽"], "pin": "你有沒有一樣捨不得放手的東西？是因為誰？留言告訴我。"},
 "EP08": {"story": ("外星人問我記不記仇", "哥哥一句「不顧家」讓彥彬記了好幾年，兩人從此不說話，連哥哥的來電都掛掉；外星人問他說了幾次、你又想了幾次，彥彬才發現哥哥每次回家都在問他過得好不好，決定下次接起來先叫一聲哥。", "有沒有一句話，你記了好多年？", "他說一次，別讓自己氣好幾年。", ["一句話說一次，記著的是自己", "他一直打來，是因為還在乎你", "接起來，先叫一聲"]),
          "tags": ["外星人", "記仇", "兄弟", "家人吵架", "原諒"], "pin": "有沒有一個家人，你好久沒接他的電話？留言告訴我。"},
 "EP09": {"story": ("外星人問我認不認錯", "彥彬錯怪孩子弄壞東西，罵完才知道不是他，卻站在孩子門外開不了口；外星人問當爸爸就不能說對不起嗎，又問他小時候被冤枉最想聽到什麼，彥彬想起自己等了好多年的那句道歉，不想讓孩子也等那麼久。", "錯怪了家人，你開得了口道歉嗎？", "一句對不起，不會讓你變小。", ["知道錯了，卻開不了口", "想起自己也被冤枉過", "門外站夠了，敲門說錯了"]),
          "tags": ["外星人", "道歉", "認錯", "親子", "面子"], "pin": "有沒有一句對不起，你一直沒說出口？留言告訴我。"},
 "EP10": {"story": ("外星人問我在猜什麼", "彥彬看見同事在講悄悄話、他一走近就停了，便認定是在說他壞話，一直回頭看；外星人問他有沒有聽到一個字，又問心裡卡著的時候還看不看得到他們的好，彥彬想起上次生病是同事幫他把事情扛下來，決定不再回頭猜。", "一句悄悄話，你會猜成什麼？", "沒聽到的話，別替別人說完。", ["沒聽到一個字，卻猜了一整天", "卡著的時候，看不到別人的好", "想起他們扛過的事，就不回頭了"]),
          "tags": ["外星人", "懷疑", "想太多", "同事", "信任"], "pin": "你有沒有因為一句悄悄話，就猜了好久？留言告訴我。"}, "EP11": {"story": ("外星人問我滿不滿足", "彥彬貼了一張照片，一直往下拉手機看按讚數，覺得別人的都比他多；外星人問多一個讚能開心多久，又問第一個按讚的人是誰，彥彬才發現每次第一個按的，都是不太會用手機的媽媽，她還留言問他吃飯了沒。", "你貼的照片，第一個按讚的是誰？", "最在乎你的人，一個讚就夠了。", ["讚再多，開心只有幾秒", "刷著別人的數字，忘了自己的", "第一個按讚的，一直是媽媽"]),
          "tags": ["外星人", "按讚", "比較", "想念媽媽", "知足"], "pin": "你貼的照片，第一個按讚的通常是誰？留言告訴我。"}, "EP12": {"story": ("外星人問我煩不煩", "彥彬講電話時對爸爸吼，因為爸爸一直問他哪天回家，問了三次；外星人問他爸爸聽完開心嗎，又問他小時候是不是也一直問問題，彥彬想起小時候問星星為什麼會亮，爸爸每次都蹲下來回答，才明白爸爸不是忘了，是太想見他。", "家人一直問同樣的事，你會不耐煩嗎？", "他一直問，是因為太想見你。", ["問了三次，是因為想你", "想起小時候，他都蹲下來答", "這次換我蹲下來答"]),
          "tags": ["外星人", "不耐煩", "生氣", "爸爸", "想家"], "pin": "家裡有沒有一個人，總是一直問你哪天回家？留言告訴我。"},
 "EP13": {"story": ("外星人問我停不下來", "彥彬一直滑手機，明知熬夜不好還是停不下來；外星人問他是怕錯過，還是怕無聊，彥彬承認是怕一個人安靜下來，想到白天沒說完的話。外星人又問他心裡空的時候想聽誰，彥彬才發現想聽的人一直都在，把手機放一邊就找得到。", "停不下來的時候，你在躲什麼？", "累了就先停一停，想見的人一直都在。", ["一打開就停不下來", "怕安靜下來，想到沒說完的話", "想聽的人，其實一直都在"]),
          "tags": ["外星人", "滑手機", "停不下來", "想太多", "陪伴"], "pin": "你最近一次明知不好還停不下來，是在躲什麼？留言告訴我。"},
}
ALIEN_SETTING = "夜晚城市天台，玻璃欄杆外是城市燈火，一艘銀色蛋形飛船停在一旁、艙門微開，小圓桌上兩杯冒煙的熱飲，兩張椅子"
# 2026-12-18 使用者「真誠同行也是 取消咖啡」（接在與神對話「不要像圖一，一樣離很遠」之後）：EP06 起拿掉小圓桌與熱飲，
# 兩人並排坐在靠在一起的兩張椅子上、同一深度、離鏡頭一樣遠，身體轉向對方近距離面對面；EP05 以前已上架不動
ALIEN_SIDE_FROM = 6
ALIEN_SETTING_SIDE = "夜晚城市天台，玻璃欄杆外是城市燈火，一艘銀色蛋形飛船停在一旁、艙門微開，兩張椅子並排靠在一起"
def alien_side(ep): return ep in ALIEN_EPS and int(ep[2:]) >= ALIEN_SIDE_FROM
ALIEN_CHAR = "外星人｜固定小身材，身高固定 110 公分、像小孩子一樣矮小，每段畫面體型大小完全一致，不可忽大忽小；與彥彬同框時，站著頭頂約到彥彬的腰部、坐著頭頂只到彥彬的肩膀下方，外星人的頭比彥彬的頭小、全身明顯比彥彬小一號，比例固定、每段都一樣。可愛的小外星人，淡藍色皮膚、光滑細緻，大大的棕色圓眼睛，尖耳內側粉紅，頭頂兩根發光的短觸角。服裝：米白色毛衣、灰色長褲、米白色鞋。色彩：淡藍、米白、灰、棕眼。表情好奇、友善。"

# 外星人版獨立（2026-12-12 使用者選「獨立成新系列，EP08 移出」）：原外星人 EP08 的資料已搬進 ALIEN_DATA／ALIEN_META 的 EP01，
# 真誠同行 EP08 起照常是若熙問、彥彬答（2026-12-13 每日迭代補 n+4）。

EP01_TITLE = "先問再說"

def count_chars(s):
    return sum(1 for ch in s if unicodedata.category(ch)[0] not in ("P","Z"))

# 不提錢（2026-12-07 使用者指示「真誠同行 劇本 不要提到錢」）：產出的頁面與 plans.json 都不能出現這些字
MONEY_WORDS = ["錢", "帳單", "收入", "賺", "薪水", "薪資", "房貸", "學費", "貸款", "負債", "欠債", "收益", "財富", "理財", "經濟", "存款", "獎金", "金額", "money"]

# 不再出現的字（2026-12-09 使用者指示「邀朋友、前輩、陪人 這種文字 不要在出現」）
BANNED_WORDS = ["邀朋友", "前輩", "陪人", "對照流程", "教材"]  # 2026-12-09 再加「對照流程」（使用者：這句話也不妥）

def money_check(name, text):
    hit = sorted({w for w in MONEY_WORDS + BANNED_WORDS if w in text})
    assert not hit, f"{name} 出現跟錢有關的字：{hit}"

# 若熙提問、彥彬回答（2026-12-09 使用者指示「真誠同行的劇本 是 若熙問 彥彬回答」「從 ep03開始」）
ASK_FROM = 3
# 外星人版試播（2026-12-11 使用者：「讚率很低，角色改成外星人與彥彬的對話」，選「先試一集」）：這些集數由外星人提問、彥彬回答，其他規則照舊
ALIEN_EPS = set(ALIEN_DATA) if ALIEN_MODE else set()

# 光線：外星人版是夜晚頂樓（2026-12-11 使用者：「劇本要符合外星人的場景」）
def light(ep):
    return "夜晚城市燈光與飛船淡藍微光照在兩人臉上" if ep in ALIEN_EPS else "溫暖自然光"

def asker(ep):
    return "外星人" if ep in ALIEN_EPS else "若熙"

def ask_answer_check(ep, segs):
    if int(ep[2:]) < ASK_FROM: return
    for i, (sec, kind, spk, text) in enumerate(segs):
        want = asker(ep) if i % 2 == 0 else "彥彬"
        assert spk == want, (ep, i + 1, spk, "應該是" + want)
        if spk == asker(ep): assert "？" in text, (ep, i + 1, asker(ep) + "要提問", text)

def check(ep, segs):
    ask_answer_check(ep, segs)
    for sec, kind, spk, text in segs:
        if kind == "line":
            body = re.sub(r"^「|」$", "", text)
            n = count_chars(body)
            assert sec >= 4, (ep, text)
            assert n <= 3*sec, (ep, text, n, sec)
    total = sum(s[0] for s in segs)
    assert total == 57, (ep, total)
    assert len(segs) == 10, (ep, len(segs))
    return total

import datetime
STAMP = "更新 " + datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=8))).strftime("%Y/%m/%d %H:%M")

CSS = """
  :root{--paper:#F5F0E3;--paper-2:#FFFCF6;--ink:#1E1A14;--ink-soft:#5C5343;--ink-faint:#A0937A;--line:rgba(30,25,18,.11);--gold:#A8782E;--gold-deep:#7E5A22;--gold-soft:#D9B873;--gold-wash:rgba(168,120,46,.12);--shadow:0 1px 2px rgba(30,25,18,.04),0 16px 36px rgba(30,25,18,.08);--serif:"Noto Serif TC","Songti TC","PMingLiU",serif;--sans:-apple-system,BlinkMacSystemFont,"PingFang TC","Noto Sans TC","Microsoft JhengHei",sans-serif;}
  @media (prefers-color-scheme: dark){:root:not([data-theme="light"]){--paper:#17140F;--paper-2:#1F1B15;--ink:#F1EADB;--ink-soft:#BDB39C;--ink-faint:#867D68;--line:rgba(255,245,225,.10);--gold:#D9B873;--gold-deep:#E8CB92;--gold-wash:rgba(217,184,115,.12);--shadow:0 16px 36px rgba(0,0,0,.35);}}
  *{box-sizing:border-box;}
  html,body{margin:0;padding:0;background:var(--paper);color:var(--ink);}
  body{font-family:var(--sans);font-size:15px;line-height:1.7;-webkit-text-size-adjust:100%;padding:env(safe-area-inset-top,0) max(16px,env(safe-area-inset-right,0px)) 56px max(16px,env(safe-area-inset-left,0px));}
  .wrap{max-width:760px;margin:0 auto;}
  .top{display:flex;align-items:center;gap:12px;padding:18px 0 6px;}
  .back{display:inline-flex;align-items:center;gap:6px;min-height:44px;text-decoration:none;color:var(--gold-deep);font-size:14px;border:1px solid var(--line);background:var(--paper-2);border-radius:999px;padding:6px 14px;}
  .ver{margin-left:auto;color:var(--ink-soft);font-size:13px;letter-spacing:.5px;white-space:nowrap;font-variant-numeric:tabular-nums;}
  .cats{display:flex;gap:8px;margin:14px 0 4px;}
  .cat{font:inherit;font-size:14px;min-height:44px;display:inline-flex;align-items:center;text-decoration:none;color:var(--ink-soft);border:1px solid var(--line);background:var(--paper-2);border-radius:999px;padding:10px 18px;}
  .cat.on{color:var(--gold-deep);border-color:rgba(168,120,46,.45);background:var(--gold-wash);font-weight:600;}
  header{padding:14px 0 14px;}
  .kicker{font-family:var(--serif);font-size:13px;letter-spacing:5px;color:var(--gold);font-weight:600;margin:0 0 6px;}
  h1{font-family:var(--serif);font-size:26px;letter-spacing:3px;margin:0 0 8px;font-weight:700;}
  .sub{color:var(--ink-soft);font-size:13px;margin:0 0 18px;}
  .sec{font-family:var(--serif);font-size:15px;letter-spacing:4px;color:var(--gold-deep);font-weight:600;margin:26px 2px 12px;}
  .card{background:var(--paper-2);border:1px solid var(--line);border-radius:18px;padding:16px 18px;margin:0 0 10px;box-shadow:var(--shadow);}
  .seg-head{font-family:var(--serif);font-size:14px;font-weight:700;color:var(--gold-deep);letter-spacing:1px;margin-bottom:6px;}
  .seg-head span{font-family:var(--sans);font-weight:400;color:var(--ink-faint);margin-left:6px;letter-spacing:0;}
  .plat{margin:0 18px 12px;border:1px solid var(--line);border-radius:14px;padding:10px 14px 12px;background:var(--paper);}
  .plath{display:flex;align-items:center;justify-content:space-between;gap:10px;font-family:var(--serif);font-weight:700;color:var(--gold-deep);margin-bottom:6px;}
  .platbody{white-space:pre-wrap;word-break:break-word;font-family:var(--sans);font-size:14px;line-height:1.75;}
  .vhead{font-family:var(--serif);font-size:15px;font-weight:700;letter-spacing:3px;color:var(--gold-deep);margin:22px 18px 6px;padding-top:12px;border-top:1px dashed var(--line);}
  .card.seg{padding:0 18px 14px;}
  .card.seg>summary{list-style:none;cursor:pointer;display:flex;align-items:baseline;gap:10px;padding:16px 0 8px;margin-bottom:0;}
  .card.seg>summary::-webkit-details-marker{display:none;}
  .card.seg>summary::before{content:"›";flex:0 0 auto;color:var(--gold);font-size:20px;line-height:1;transition:transform .2s;}
  .card.seg[open]>summary::before{transform:rotate(90deg);}
  .card.seg>summary:focus-visible{outline:2px solid var(--gold);outline-offset:2px;}
  .card.seg>summary .stitle{flex:1 1 auto;min-width:0;font-family:var(--serif);font-weight:700;color:var(--gold-deep);letter-spacing:1px;margin-left:0;font-size:14px;}
  .segcp{flex:0 0 auto;font-family:var(--sans);font-size:13px;min-height:40px;font-weight:400;letter-spacing:0;line-height:1.4;color:var(--gold-deep);background:var(--gold-wash);border:1px solid rgba(168,120,46,.3);border-radius:999px;padding:8px 13px;cursor:pointer;}
  .segbody{white-space:pre-wrap;word-break:break-word;font-family:var(--sans);font-size:14px;line-height:1.75;margin:0 0 10px;}
  details.item>.segbody{padding:0 18px 12px;}
  .line{font-size:17px;}
  .bar{display:flex;flex-wrap:wrap;gap:8px;margin:6px 0 14px;}
  .cp{font:inherit;font-size:14px;min-height:44px;color:var(--gold-deep);background:var(--gold-wash);border:1px solid rgba(168,120,46,.3);border-radius:999px;padding:10px 18px;cursor:pointer;}
  .cp.done{color:#1F8A72;}
  .jump{position:sticky;top:0;z-index:5;background:var(--paper);padding:8px 0;border-bottom:1px solid var(--line);margin-bottom:6px;}
  .jtools{display:flex;gap:8px;align-items:center;}
  #q{flex:1;min-width:0;font:inherit;font-size:15px;padding:9px 14px;border-radius:999px;border:1px solid var(--line);background:var(--paper-2);color:var(--ink);outline:none;}
  #collapse{font:inherit;font-size:14px;min-height:44px;color:var(--gold-deep);background:var(--gold-wash);border:1px solid rgba(168,120,46,.3);border-radius:999px;padding:10px 16px;white-space:nowrap;cursor:pointer;}
  .jrow{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px;}
  .chip{font-size:14px;min-height:44px;display:inline-flex;align-items:center;color:var(--gold-deep);text-decoration:none;border:1px solid var(--line);background:var(--paper-2);border-radius:999px;padding:10px 15px;}
  .jstat{font-size:13px;color:var(--ink-faint);margin-top:6px;}
  details.item{scroll-margin-top:200px;background:var(--paper-2);border:1px solid var(--line);border-radius:18px;margin:0 0 10px;overflow:hidden;box-shadow:var(--shadow);}
  details.item[open]{border-color:var(--gold-soft);}
  details.item summary{cursor:pointer;padding:15px 18px;font-family:var(--serif);font-weight:700;letter-spacing:1px;list-style:none;}
  details.item summary::-webkit-details-marker{display:none;}
  details.item>summary::after{content:"›";float:right;color:var(--gold);font-size:22px;line-height:1;transition:transform .2s;}
  details.item[open]>summary::after{transform:rotate(90deg);}
  details.item .bar{padding:0 18px 12px;}
  details.item pre{white-space:pre-wrap;word-break:break-word;font-family:var(--sans);font-size:14px;line-height:1.75;margin:0;padding:14px 18px 20px;border-top:1px solid var(--line);}
  pre.prompt{white-space:pre-wrap;word-break:break-word;background:#0f0d0a;color:var(--ink);border:1px solid var(--line);border-radius:12px;padding:12px 14px;font-family:ui-monospace,Menlo,monospace;font-size:13px;line-height:1.7;margin:6px 0 10px;}
  .line b{color:var(--gold-deep);font-weight:700;margin-right:2px;}
  .scene{color:var(--ink-soft);font-size:14px;font-style:italic;}
  .ep-list a{display:block;text-decoration:none;color:var(--ink);}
  .ep-list .card{transition:border-color .2s;}
  .ep-list a:hover .card,.ep-list a:active .card{border-color:var(--gold-soft);}
  .ep-list .seg-head{margin-bottom:2px;}
  .ep-list .ttl{font-family:var(--serif);font-size:18px;font-weight:700;letter-spacing:1px;}
  .note{margin-top:26px;font-size:13px;color:var(--ink-faint);border-top:1px solid var(--line);padding-top:14px;}
  a{color:var(--gold-deep);}
  :focus-visible{outline:2px solid var(--gold);outline-offset:2px;}
"""

CHARS = [
  ("若熙", "女性，35 歲，160 公分，體型正常。長捲髮，側邊編成麻花辮；開朗溫暖的表情。服裝：米白荷葉邊上衣、米色長裙、淺色平底鞋。色彩：米白、米色、深棕髮色。"),
  ("彥彬", "男性，35 歲，體型正常。圓框銀色細邊眼鏡，短黑髮。服裝：白色格紋襯衫、深灰長褲、咖啡色皮帶與皮鞋。色彩：白、深灰、咖啡、眼鏡銀。"),
]

def char_block():
    rows = "".join(f'<div class="card"><div class="seg-head">{html.escape(n)}</div><div class="line">{html.escape(d)}</div></div>' for n, d in CHARS)
    return '<div class="sec">角色設定</div>' + rows

# 兩人同框的段落（集數, 段號）；沒列在這裡的段落只放說話者一人。目前沒有兩人同框的段落。
# 兩人同框、面對面談話（2026-12-10 使用者指示「對話場景改成兩人同框」「改成面對面談話」，皆從 EP04 開始）：EP04 起每段都是彥彬與若熙面對面、中景
TWO_SHOT_FROM = 4
TWO_SHOT = {(ep, n) for ep in EPS if int(ep[2:]) >= TWO_SHOT_FROM for n in range(1, len(EPS[ep][1]) + 1)}

def seg_cast(ep, n, spk):
    """回傳（人物描述, 景別）。同框時兩人都寫進提示詞，景別固定中景。"""
    if (ep, n) in TWO_SHOT:
        other = asker(ep) if spk == "彥彬" else "彥彬"
        # 2026-12-10 使用者再指示「改成面對面談話 ep04 開始」：兩人隔桌面對面坐著談話，側面構圖
        # 2026-12-14 使用者回報「EP03 9-10 外星人還是忽大忽小」（第 9 段外星人變大、背景多一張桌子）：
        # 每段固定同一個機位與距離，兩人離鏡頭一樣遠，只有一張小圓桌，避免透視把外星人放大
        lock = ("每段鏡頭位置、距離與構圖完全相同（和第 1 段同一個機位），兩人離鏡頭一樣遠、坐姿全身完整入鏡，"
                "外星人不可比彥彬更靠近鏡頭，畫面裡只有這一張小圓桌與兩杯熱飲，背景沒有其他桌椅，") if asker(ep) == "外星人" else ""
        head = "兩人隔著桌子面對面坐著談話，側面構圖，"
        if alien_side(ep):
            head = ("兩人並排坐在靠在一起的兩張椅子上，在同一條水平線上、離鏡頭一樣遠，身體轉向對方近距離面對面談話，相距約半個身寬，側面構圖，")
            lock = ("每段鏡頭位置、距離與構圖完全相同（和第 1 段同一個機位），攝影機在兩人正前方、與兩人距離相同，坐姿全身完整入鏡，"
                    "外星人不可比彥彬更靠近鏡頭，彥彬也不可比外星人更靠近鏡頭，兩人不可一前一後，畫面裡沒有桌子、沒有杯子與飲料，背景沒有其他桌椅，")
        cast = "，".join(SEG_CHAR[k] for k in ("彥彬", asker(ep)))
        if alien_side(ep): cast = cast.replace("咖啡色", "深棕色").replace("、咖啡、", "、深棕、")  # 提示詞不出現「咖啡」，以免生成咖啡杯
        return (head + lock + cast + f"，{spk}看著{other}說話，{other}看著{spk}專心聽", "中景")
    return (SEG_CHAR.get(spk, spk), "中景" if n % 3 == 1 else ("近景" if n % 3 == 2 else "中景"))

SEG_CHAR = {
  "若熙": "若熙｜女性，35 歲，160 公分，體型正常。長捲髮，側邊編成麻花辮；開朗溫暖的表情。服裝：米白荷葉邊上衣、米色長裙、淺色平底鞋。色彩：米白、米色、深棕髮色。",
  "彥彬": "彥彬｜男性，35 歲，體型正常。圓框銀色細邊眼鏡，短黑髮。服裝：白色格紋襯衫、深灰長褲、咖啡色皮帶與皮鞋。色彩：白、深灰、咖啡、眼鏡銀。",
  "媽媽": "媽媽｜中年，米色針織外套，短髮。",
  "外星人": "外星人｜身高約 140 公分的友善小外星人，淡藍色光滑皮膚，大大的圓眼睛，頭上兩根短觸角，表情好奇可愛。服裝：銀白色連身衣。色彩：淡藍、銀白。坐在椅子上與人等高。",
}

def page(title, body):
    body = body.replace('</a></div>', '</a><span class="ver">' + STAMP + '</span></div>', 1)
    return f"""<!DOCTYPE html>
<html lang="zh-Hant">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{html.escape(title)}</title>
<style>{CSS}</style>
</head>
<body>
<main>
{body}
</main>
</body>
</html>
"""

SETTING = {"EP01": "咖啡廳窗邊", "EP02": "家裡餐桌", "EP03": "清晨廚房", "EP04": "社區圖書館長桌", "EP05": "咖啡廳窗邊", "EP06": "咖啡廳窗邊", "EP07": "咖啡廳窗邊", "EP08": "咖啡廳窗邊"}
STORY = {
 "EP01": ("每天都累到喘不過氣", "若熙天天加班、陪不到小孩，彥彬先認同她的累，再一步步問出她最想要的畫面，請她把想改變的理由寫下來。", "如果時間能自己安排，你最想把時間放在哪裡？", "先找到自己為什麼，再談要做什麼。", ["先認同，再提問", "問一年後，也問最想要的畫面", "先寫下想改變的理由"]),
 "EP02": ("想答應又猶豫", "若熙想答應又猶豫，彥彬先認同她的擔心，問清楚她能給的時間，再約時間把風險講清楚，讓她自己判斷。", "想答應又怕後悔，你會先問清楚什麼？", "標準由自己定，選擇才踏實。", ["猶豫很正常，先說出擔心", "時間照自己的節奏排", "風險講清楚，再自己決定"]),
 "EP03": ("失敗三次還想做", "彥彬一天失敗三次，若熙問他會不會想放棄、記下來有什麼用、為什麼還想做；彥彬說他記下哪裡沒說好，下次說得更好，因為真心喜歡這份事業才做得久，也教她怎麼找到自己喜歡的事。", "失敗三次，你還會想做嗎？", "熱愛在過程裡，不在結果裡。", ["失敗了就記下哪裡沒說好", "記下來，下次說得更好", "真心喜歡，才做得久"]),
 "EP04": ("怕學不會好孤單", "若熙怕開始做以後學不會、卡住沒人問，也怕影響家人；她一題一題問，彥彬回答第一週誰都記不住、每天可以問一題、有人陪著一起練，並先守住時間、家人和自己。", "怕學不會的時候，你最想先問什麼？", "先守住時間、家人與自己。", ["會怕很正常，有問題每天問", "有人陪著一起練，不是一個人", "守不住的，就不做"]),
 "EP05": ("媽媽一直替我擔心", "若熙的媽媽擔心她被騙，若熙問彥彬該怎麼跟媽媽談；彥彬陪她先別急著解釋，問出媽媽真正的擔心，謝謝她關心、答應不勉強自己，說出心裡在乎的事；家人還不放心，就先不做。", "家人擔心你被騙，你會先問什麼？", "先聽懂家人的擔心，不急著說服。", ["先別急著解釋，問出真正的擔心", "謝謝關心，答應不勉強自己", "家人還不放心，就先不做"]),
 "EP06": ("做到一半想放棄", "若熙學了三個月還卡住，想放棄，覺得一直沒進步；彥彬陪她先回頭看當初為什麼開始，不急著問做不做得到，先問自己還想不想，停一週好好休息，想清楚了不做也沒關係。", "做到一半想放棄，先好好休息。", "做到一半想停，先回頭看清楚為什麼開始", ["想放棄很正常，先別急著決定", "先問自己還想不想", "停一週休息，不做也沒關係"]),
 "EP07": ("忙到忘了照顧自己", "若熙最近忙到忘了吃飯，一題一題問彥彬怎麼顧好自己；彥彬說他每天先留半小時給自己，心穩了做事才不亂，排不進去就先少做一件，不用內疚，她也值得被照顧。", "忙到忘了自己，你今天留了多久給自己？", "先顧好自己，才顧得好家人和想做的事。", ["會擔心很正常，先承認自己也會累", "每天先留半小時給自己", "排不進去就少做一件，不用內疚"]),
 "EP08": ("下班只剩一小時", "若熙下班後每天只剩一小時，擔心不夠用來學一份新的事業；彥彬說自己剛開始也是這樣：一次只學一件事，加班的日子就休息，晚飯照樣陪家人吃，節奏由自己定。", "每天只有一小時，也能開始學一份新的事業嗎？", "一小時也夠開始，一次學一件事，節奏由你自己定。", ["一次只學一件事", "加班的日子就休息，不勉強自己", "晚飯照樣陪家人吃，家人才放心"]),
}
TAGS = "#真誠同行 #陪伴 #溝通 #找到為什麼 #生活"
# 每集的 YouTube 標記（2026-12-07 使用者指示「關鍵字也要納入每日迭代，兩套劇本都是」「關鍵字要符合我的劇本去引流」）：
# 共用的 TAGS 之外，再加符合該集內容、觀眾會搜尋的生活說法。不提錢（見 MONEY_WORDS）、健康、產品，不用「制度」「成本」「女兒」「兒子」。
EP_TAGS = {
 "EP01": ["工作壓力", "加班", "好累", "陪小孩", "人生方向"],
 "EP02": ["猶豫", "做決定", "選擇", "怕後悔", "風險"],
 "EP03": ["被拒絕", "挫折", "堅持", "熱愛", "成長"],
 "EP04": ["怕學不會", "新手", "孤單", "有人陪", "學習"],
 "EP05": ["家人擔心", "家人溝通", "怕被騙", "信任", "傾聽"],
 "EP06": ["想放棄", "做到一半", "堅持", "猶豫", "成長"],
 "EP07": ["照顧自己", "太忙", "時間安排", "生活平衡", "家人"],
 "EP08": ["下班時間", "一小時", "加班", "陪家人", "慢慢來"],
}
def ep_tags(ep):
    base = [t.lstrip("#") for t in TAGS.split()]
    return base + [t for t in EP_TAGS.get(ep, []) if t not in base]
PIN = {
 "EP01": "明天準時下班的話，你第一個想去哪裡？",
 "EP02": "做新決定前，你最怕時間不夠、家人反對，還是自己做不到？",
 "EP03": "被拒絕之後，你會記下來再改、先放著，還是不再試？",
 "EP04": "你最想守住的是什麼？留言分享。",
 "EP05": "家人擔心你的時候，你會怎麼回應？留言告訴我。",
 "EP06": "做到一半想停，你會先回頭看哪一件事？留言告訴我。",
 "EP07": "你今天留了多久給自己？留言告訴我。",
 "EP08": "如果每天只有一小時，你最想先學什麼？留言告訴我。",
}


# 2026-12-19 使用者回報「真誠同行 置頂留言 沒有複製」：剪貼簿 API 失敗（手機常見）時改用 textarea 備援；
# 仍失敗就選取置頂留言文字，讓使用者長按複製，不再只顯示「複製失敗」。
PCP_JS = """<script>(function(){document.addEventListener('click',function(e){var b=e.target.closest('.pcp');if(!b)return;e.preventDefault();
var t=b.hasAttribute('data-text')?b.getAttribute('data-text'):((document.getElementById(b.getAttribute('data-copy'))||{}).textContent||'');if(!t)return;
var old=b.getAttribute('data-label')||b.textContent;b.setAttribute('data-label',old);
function selectPre(){var card=b.closest('.card');var pre=(card&&card.querySelector('pre'))||(b.parentNode&&b.parentNode.previousElementSibling);if(!pre)return;var r=document.createRange();r.selectNodeContents(pre);var s=window.getSelection();s.removeAllRanges();s.addRange(r);}
function done(ok){b.textContent=ok?'已複製 ✓':'請長按文字複製';if(!ok)selectPre();setTimeout(function(){b.textContent=old;},ok?1600:3000);}
function fb(){var ta=document.createElement('textarea');ta.value=t;ta.setAttribute('readonly','');ta.style.cssText='position:fixed;left:0;top:0;width:1px;height:1px;opacity:0;font-size:16px;';document.body.appendChild(ta);ta.focus();ta.select();ta.setSelectionRange(0,t.length);var ok=false;try{ok=document.execCommand('copy');}catch(x){}document.body.removeChild(ta);done(ok);}
if(navigator.clipboard&&window.isSecureContext){navigator.clipboard.writeText(t).then(function(){done(true);},fb);}else{fb();}
});})();</script>"""
COPY_JS = "<script>\n(function(){\n  // 複製全文：純文字照舊，另附格式文字（標題、灰色區塊），貼到 Mac 備忘錄可用。\n  var b = document.getElementById('copyall'); if (!b) return;\n  b.addEventListener('click', function(e){\n    e.preventDefault();\n    var txt = document.getElementById('fulltxt').value;\n    var rich = document.getElementById('fullrich').innerHTML.replace(/<div><button[^>]*pcp[^>]*>[^<]*<\\/button><\\/div>/g, '');  // 備忘錄裡不要出現「複製這段」\n    var done = function(){ b.textContent = '已複製 ✓'; b.classList.add('done'); setTimeout(function(){ b.textContent = '複製全文'; b.classList.remove('done'); }, 1600); };\n    var set = false;\n    var onCopy = function(ev){ ev.clipboardData.setData('text/plain', txt); ev.clipboardData.setData('text/html', rich); ev.preventDefault(); set = true; };\n    document.addEventListener('copy', onCopy);\n    var ta = document.createElement('textarea');\n    ta.value = txt; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;left:0;top:0;opacity:0;';\n    document.body.appendChild(ta); ta.select();\n    try { document.execCommand('copy'); } catch (err) {}\n    document.removeEventListener('copy', onCopy); document.body.removeChild(ta);\n    if (set) return done();\n    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(done, function(){ b.textContent = '請手動長按複製'; });\n    else b.textContent = '請手動長按複製';\n  });\n})();\n</script>\n"

def quote(text):
    """台詞本身已帶「」時不再多包一層（避免提示詞出現「「…」」）。"""
    t = text.strip()
    return t if t.startswith("「") else f"「{t}」"


PL_URL = "https://youtube.com/playlist?list=PLCsvu-VkBx9I"

# 四、YouTube 播放清單與發布設定（照 line-bot/YtUpload.gs 的「真誠同行」實際上傳設定寫）
def yt_settings(ep):
    main_title = STORY[ep][0]
    return [
        ("播放清單", "真誠同行｜一分鐘的陪伴對話（公開，已建立：" + PL_URL + "；上傳時自動加入）"),
        ("上傳方式", f"影片放進雲端硬碟「全平台自動上傳／真誠同行」，檔名要有集數（例：{ep}.mp4），每 15 分鐘自動上傳"),
        ("公開時間", "每天中午 12:00（台北時間）公開一支，依集數順序；先以私人上傳，再排程公開"),
        ("標題、說明、標記", "自動讀 recruit/plans.json（與本頁三、YouTube 發布內容相同）"),
        ("影片類別", "人物與網誌"),
        ("觀眾", "不是為兒童打造"),
        ("變造或合成內容（AI 標記）", "是"),
        ("置頂留言", "發布後由頻道手動留言並置頂（內容見三、YouTube 發布內容）"),
        ("短片封面大字", f"{main_title}（唯一文字，放上方約 15%，由後製加上）"),
    ]

NOTES = [
    "本集只談為什麼，不談療效或成效，也沒有催促或施壓。",
    "外星人提問、彥彬回答，兩人每段同框、在夜晚天台面對面聊天；外星人身高固定 110 公分。",
    "每段台詞都緊扣本集主題，一聽就懂：不跳話題、不用沒交代的「這個」「那些」。",
    "台詞不提制度、成本，只講風險；不用「女兒」「兒子」，改說「小孩」。",
    "台詞依各段秒數控制，每秒約 3 字以內，語速放慢。",
    "畫面不出現任何文字。",
]

def full_script(ep, title, segs):
    """整集純文字與格式文字（複製全文用）：標題、全部台詞、基本資料、複製貼上提示詞、YT 發布內容。"""
    setting = SETTING[ep]
    main_title, story, hook, theme, bullets = STORY[ep]
    yt_title = f"{ep}｜{main_title} {TAGS.split()[0]}"
    desc = "\n".join([
        "關注頻道，每天一則真誠同行。",
        "覺得有幫助，就分享給需要的朋友，順手按個讚。",
        hook,
        f"真誠同行 {ep}，這段對話想告訴你：{theme}",
        "",
        "本集重點：",
    ] + ["・" + b for b in bullets] + ["", "真誠同行播放清單：" + PL_URL, "", "本系列是陪伴與溝通的分享，不賣產品，也不做任何承諾。", "", TAGS])
    L = []  # (kind, text): h1 / h2 / p / code
    L.append(("h1", f"真誠同行 {ep}｜{main_title}"))
    L.append(("h2", "置頂留言")); L.append(("code", PIN[ep]))
    L.append(("h2", "全部台詞"))
    for sec, kind, spk, text in segs:
        if kind == "line":
            L.append(("p", f"{spk}：{text}"))
    L.append(("h2", "一、基本資料"))
    L.append(("p", f"影片標題：{yt_title}"))
    L.append(("p", f"劇情：{story}"))
    L.append(("p", f"畫面風格：紀錄片隨手拍風格，{"夜晚" if ep in ALIEN_EPS else "自然光"}，色彩柔和，固定場景：{setting}。"))
    L.append(("p", "格式：直式 9:16 與橫式 16:9 同一套台詞，約 57 秒，10 段。"))
    L.append(("p", f"封面大字：{main_title}"))
    L.append(("h2", "二、複製貼上專區"))
    L.append(("p", "每一段的提示詞只寫畫面中入鏡的角色：只有一人入鏡就只放一位角色，兩人同框才放兩位，直接複製即可。"))
    for label, prefix in (("9:16 直式", "9:16 直式"), ("16:9 橫式", "16:9 橫式")):
        L.append(("h3", label))
        t = 0
        for n, (sec, kind, spk, text) in enumerate(segs, 1):
            start, end = t, t + sec
            t = end
            ch, shot = seg_cast(ep, n, spk)
            prompt = (f"{prefix}，景別：{shot}，運鏡：固定鏡頭不移動，{setting}，"
                      f"{ch}，{spk}說：{quote(text)}，{light(ep)}，紀錄片隨手拍風格，"
                      "無字幕、無文字、無對白字幕、無水印，聲音乾淨，沒有背景雜音，沒有背景音樂，只有人聲。")
            # 2026-12-18 使用者指示「在劇本近景/中景後面加上影片比例」
            L.append(("h3", f"{n}｜0:{start:02d}–0:{end:02d}（{sec} 秒）｜{shot}｜{prefix.split()[0]}"))
            L.append(("p", f"{spk}：{text}"))
            L.append(("code", prompt))
    L.append(("h2", "三、YouTube 發布內容"))
    L.append(("h3", "影片標題")); L.append(("code", yt_title))
    L.append(("h3", "影片說明")); L.append(("code", desc))
    L.append(("h3", "標籤")); L.append(("code", TAGS))
    L.append(("h3", "YouTube 標記")); L.append(("code", "、".join(ep_tags(ep))))
    L.append(("h2", "四、YouTube 播放清單與發布設定"))
    for k, v in yt_settings(ep):
        L.append(("p", f"{k}：{v}"))
    L.append(("h2", "五、備註"))
    for x in NOTES:
        L.append(("p", "・" + x))
    L.append(("p", "本系列是陪伴與溝通的分享，不賣產品，也不做任何承諾。"))
    # 六、各平台貼文（2026-12-07）：純文字版（劇本頁的複製用）也要有，與 ep_page 的同一段內容
    import sys as _sys
    _sys.path.insert(0, str(Path(__file__).resolve().parent))
    import social_posts as _sp
    _ig, _fb, _th, _thr, _tk = _sp.build(STORY[ep][2], STORY[ep][3], STORY[ep][4], "", TAGS.split(), "真誠同行播放清單：" + PL_URL)
    L.append(("h2", "六、各平台貼文"))
    L.append(("p", "Instagram"));  L.append(("code", _ig))
    L.append(("p", "Facebook"));   L.append(("code", _fb))
    L.append(("p", "Threads（主串）"));  L.append(("code", _th))
    L.append(("p", "Threads（第一則回覆）")); L.append(("code", _thr))
    L.append(("p", "TikTok")); L.append(("code", _tk))
    L.append(("p", "小紅書")); L.append(("code", _sp.xhs_copy(STORY[ep][2], STORY[ep][3], STORY[ep][4], TAGS.split())))
    # 2026-12-06 使用者回報貼到備忘錄「字變很大、又無法縮小」：照 PR #573 的結論，
    # 純文字段落之間留空行；格式文字的標題用一般大小的粗體（不用 h1–h3，備忘錄會放大字），
    # 提示詞是灰色區塊；要收合時在備忘錄手動設「子標題」。
    plain_lines = []
    esc_ = lambda x: html.escape(x, quote=False)
    rich = []
    def gap():
        if plain_lines and plain_lines[-1] != "": plain_lines.append("")
        if rich and rich[-1] != "<div><br></div>": rich.append("<div><br></div>")
    for k, t in L:
        if k in ("h1", "h2", "h3"):
            gap(); plain_lines.append(t); rich.append(f"<div><b>{esc_(t)}</b></div>")
        elif k == "code":
            plain_lines.append(t); rich.append(f"<pre>{esc_(t)}</pre><div><button type=\"button\" class=\"cp pcp\" data-text=\"{html.escape(t, quote=True)}\">複製這段</button></div>"); gap()
        else:
            for part in t.split("\n"):
                if part.strip():
                    plain_lines.append(part); rich.append(f"<div>{esc_(part)}</div>")
                else:
                    gap()
    while plain_lines and plain_lines[-1] == "": plain_lines.pop()
    plain = "\n".join(plain_lines)
    return plain, "<meta charset=\"utf-8\">" + "".join(rich)

def ep_page(ep, title, segs):
    total = check(ep, segs)
    esc = lambda x: html.escape(x, quote=False)
    setting = SETTING[ep]
    main_title, story, hook, theme, bullets = STORY[ep]
    ep_no = ep
    yt_title = f"{ep_no}｜{main_title} {TAGS.split()[0]}"
    desc = "\n".join([
        "關注頻道，每天一則真誠同行。",
        "覺得有幫助，就分享給需要的朋友，順手按個讚。",
        hook,
        f"真誠同行 {ep_no}，這段對話想告訴你：{theme}",
        "",
        "本集重點：",
    ] + ["・" + b for b in bullets] + ["", "真誠同行播放清單：" + PL_URL, "", "本系列是陪伴與溝通的分享，不賣產品，也不做任何承諾。", "", TAGS])
    plain_all, rich_all = full_script(ep, title, segs)
    parts = ['<div class="wrap"><div class="top"><a class="back" href="index.html">‹ 回真誠同行</a></div>',
             '<header><p class="kicker">真誠同行</p>', f'<h1>真誠同行 {ep_no}｜{main_title}</h1>', f'<p class="sub">{SUB.replace("若熙", asker(ep)).replace("咖啡廳窗邊", "夜晚頂樓天台、飛船旁" if ep in ALIEN_EPS else "咖啡廳窗邊")}</p></header>',
             '<div class="bar"><button type="button" class="cp" id="copyall">複製全文</button></div>',
             f'<textarea id="fulltxt" hidden>{html.escape(plain_all, quote=False)}</textarea>',
             f'<template id="fullrich">{rich_all}</template>']
    # 全部台詞
    items = []
    for sec, kind, spk, text in segs:
        if kind == "line":
            items.append(f'<li><b>{esc(spk)}：</b>{esc(text)}</li>')
    parts.append('<div class="sec">置頂留言</div><div class="card"><pre class="prompt">' + esc(PIN[ep]) + '</pre>'
                 '<div class="bar"><button type="button" class="cp pcp" data-text="' + html.escape(PIN[ep], quote=True) + '">複製置頂留言</button></div></div>')
    parts.append('<div class="sec">全部台詞</div><div class="card"><ol class="dlg">' + "".join(items) + '</ol></div>')
    # 一、基本資料
    parts.append('<div class="sec">一、基本資料</div><div class="card">'
                 f'<div class="line"><b>影片標題：</b>{esc(yt_title)}</div>'
                 f'<div class="line"><b>劇情：</b>{esc(story)}</div>'
                 f'<div class="line"><b>畫面風格：</b>紀錄片隨手拍風格，{"夜晚" if ep in ALIEN_EPS else "自然光"}，色彩柔和，固定場景：{esc(setting)}。</div>'
                 f'<div class="line"><b>格式：</b>直式 9:16 與橫式 16:9 同一套台詞，約 57 秒，10 段。</div>'
                 f'<div class="line"><b>封面大字：</b>{esc(main_title)}</div></div>')
    # 二、複製貼上專區
    parts.append('<div class="sec">二、複製貼上專區</div>')
    parts.append('<div class="note">每一段的提示詞只寫畫面中入鏡的角色：只有一人入鏡就只放一位角色，兩人同框才放兩位，直接複製即可。</div>')
    shots = ["近景", "中景", "遠景"]
    for label, prefix in (("9:16 直式", "9:16 直式"), ("16:9 橫式", "16:9 橫式")):
        parts.append(f'<div class="sec">{label}</div>')
        t = 0
        for n, (sec, kind, spk, text) in enumerate(segs, 1):
            start, end = t, t + sec
            t = end
            ch, shot = seg_cast(ep, n, spk)
            prompt = (f"{prefix}，景別：{shot}，運鏡：固定鏡頭不移動，{setting}，"
                      f"{ch}，{spk}說：{quote(text)}，{light(ep)}，紀錄片隨手拍風格，"
                      "無字幕、無文字、無對白字幕、無水印，聲音乾淨，沒有背景雜音，沒有背景音樂，只有人聲。")
            # 每一段可收合（2026-12-15 使用者指示「每一個分段要能縮小」），預設收起
            parts.append(f'<details class="card seg"><summary class="seg-head"><button type="button" class="segcp">複製</button><span class="stitle">{n}｜0:{start:02d}–0:{end:02d}<span>（{sec} 秒）｜{shot}｜{prefix.split()[0]}</span></span></summary>'
                         f'<div class="line"><b>{esc(spk)}：</b>{esc(text)}</div>'
                         f'<pre class="prompt">{esc(prompt)}</pre></details>')
    # 三、YouTube 發布內容
    parts.append('<div class="sec">三、YouTube 發布內容</div><div class="card">'
                 f'<div class="line"><b>影片標題</b></div><pre class="prompt">{esc(yt_title)}</pre>'
                 f'<div class="line"><b>影片說明</b></div><pre class="prompt">{esc(desc)}</pre>'
                 f'<div class="line"><b>標籤</b></div><pre class="prompt">{esc(TAGS)}</pre>'
                 f'<div class="line"><b>YouTube 標記</b></div><pre class="prompt">{esc("、".join(ep_tags(ep)))}</pre></div>')
    parts.append('<div class="sec">四、YouTube 播放清單與發布設定</div><div class="card">' +
                 "".join(f'<div class="line"><b>{esc(k)}：</b>{esc(v)}</div>' for k, v in yt_settings(ep)) + '</div>')
    parts.append('<div class="sec">五、備註</div><div class="card">' +
                 "".join(f'<div class="line">・{esc(x)}</div>' for x in NOTES) + '</div>')
    # 六、各平台貼文（2026-12-07 使用者指示）：IG／FB／Threads 各自的寫法，從同一集的開場、重點與主題產生
    import sys as _sys
    _sys.path.insert(0, str(Path(__file__).resolve().parent))
    import social_posts as _sp
    _ig, _fb, _th, _thr, _tk = _sp.build(hook, theme, bullets, "", TAGS.split(), "真誠同行播放清單：" + PL_URL)
    def _pb(label, key, text):
        return (f'<div class="line"><b>{label}</b></div><pre class="prompt">{esc(text)}</pre>'
                f'<div class="bar"><button type="button" class="cp pcp" data-text="{html.escape(text, quote=True)}">複製{label}</button></div>')
    parts.append('<div class="sec">六、各平台貼文</div><div class="card">'
                 + _pb('Instagram', 'ig', _ig) + _pb('Facebook', 'fb', _fb) + _pb('Threads（主串）', 'th', _th)
                 + _pb('Threads（第一則回覆）', 'thr', _thr) + _pb('TikTok', 'tk', _tk)
                 + _pb('小紅書', 'xhs', _sp.xhs_copy(hook, theme, bullets, TAGS.split())) + '</div>')
    parts.append('<div class="note">本系列是陪伴與溝通的分享，不賣產品，也不做任何承諾。</div></div>')
    parts.append(COPY_JS)
    parts.append(PCP_JS)
    parts.append(SEGCOPY_JS)
    return page(f"真誠同行｜{ep_no} {main_title}", "\n".join(parts))

PLATCOPY_JS = "<script>(function(){document.addEventListener('click',function(e){var b=e.target.closest('.platcp');if(!b)return;e.preventDefault();var p=b.closest('.plat');var txt=p.querySelector('.platbody').textContent;var old=b.textContent;function done(ok){b.textContent=ok?'已複製 ✓':'複製失敗';setTimeout(function(){b.textContent=old;},1600);}function fb(){var ta=document.createElement('textarea');ta.value=txt;ta.setAttribute('readonly','');ta.style.cssText='position:fixed;left:0;top:0;opacity:0;';document.body.appendChild(ta);ta.select();var ok=false;try{ok=document.execCommand('copy');}catch(x){}document.body.removeChild(ta);done(ok);}if(navigator.clipboard&&window.isSecureContext){navigator.clipboard.writeText(txt).then(function(){done(true);},fb);}else{fb();}});})();</script>"

SEGCOPY_JS = "<script>(function(){document.addEventListener('click',function(e){var b=e.target.closest('.segcp');if(!b)return;e.preventDefault();e.stopPropagation();var s=b.closest('details.seg');if(!s)return;var st=s.querySelector('.stitle');var parts=[].slice.call(s.children).filter(function(c){return c.tagName!=='SUMMARY';}).map(function(c){return c.textContent;});var txt=st.textContent+'\\n'+parts.join('\\n');var old=b.textContent;function done(ok){b.textContent=ok?'已複製 ✓':'複製失敗';setTimeout(function(){b.textContent=old;},1600);}function fb(){var ta=document.createElement('textarea');ta.value=txt;ta.setAttribute('readonly','');ta.style.cssText='position:fixed;left:0;top:0;opacity:0;';document.body.appendChild(ta);ta.select();var ok=false;try{ok=document.execCommand('copy');}catch(x){}document.body.removeChild(ta);done(ok);}if(navigator.clipboard&&window.isSecureContext){navigator.clipboard.writeText(txt).then(function(){done(true);},fb);}else{fb();}});})();</script>"

INDEX_JS = """<script>
(function(){
  var q = document.getElementById('q'), stat = document.getElementById('jstat');
  var items = [].slice.call(document.querySelectorAll('details.item'));
  var chips = [].slice.call(document.querySelectorAll('.chip'));
  var total = items.length;
  var texts = items.map(function(d){ return (d.querySelector('summary').textContent + ' ' + d.querySelector('textarea').value).toLowerCase(); });
  function apply(){
    var k = q.value.trim().toLowerCase(), shown = 0, vis = {};
    items.forEach(function(d, i){ var on = !k || texts[i].indexOf(k) >= 0; d.hidden = !on; vis[d.id] = on; if (on) shown++; });
    chips.forEach(function(c){ c.hidden = !vis[c.getAttribute('data-target')]; });
    stat.textContent = k ? ('找到 ' + shown + ' 集（共 ' + total + ' 集）') : ('共 ' + total + ' 集');
  }
  q.addEventListener('input', apply);
  document.getElementById('collapse').addEventListener('click', function(){ items.forEach(function(d){ d.open = false; }); });
  document.addEventListener('click', function(e){
    var c = e.target.closest('a.chip'); if (!c) return;
    var t = document.getElementById(c.getAttribute('data-target')); if (!t) return;
    e.preventDefault(); t.open = true;
    setTimeout(function(){ t.scrollIntoView({ block: 'start' }); }, 60);
  });
  document.addEventListener('click', function(e){
    var b = e.target.closest('.cp'); if (!b || b.classList.contains('pcp')) return;
    e.preventDefault();
    var d = b.closest('details'), txt = d.querySelector('textarea').value, rich = d.querySelector('template').innerHTML.replace(/<div><button[^>]*pcp[^>]*>[^<]*<\\/button><\\/div>/g, '');  // 備忘錄裡不要出現「複製這段」
    var done = function(){ b.textContent = '已複製 ✓'; b.classList.add('done'); setTimeout(function(){ b.textContent = '複製全文'; b.classList.remove('done'); }, 1600); };
    var set = false;
    var onCopy = function(ev){ ev.clipboardData.setData('text/plain', txt); ev.clipboardData.setData('text/html', rich); ev.preventDefault(); set = true; };
    document.addEventListener('copy', onCopy);
    var ta = document.createElement('textarea');
    ta.value = txt; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;left:0;top:0;opacity:0;';
    document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); } catch (err) {}
    document.removeEventListener('copy', onCopy); document.body.removeChild(ta);
    if (set) return done();
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(done, function(){ b.textContent = '請手動長按複製'; });
    else b.textContent = '請手動長按複製';
  });
})();
</script>
"""

SEG_HEAD_PLAIN = re.compile(r"^\d+｜0:\d{2}–0:\d{2}（\d+ 秒）｜\S+$")
SEC_HEAD_PLAIN = re.compile(r"^[一二三四五六]、")


VERSION_PLAIN = re.compile(r"^(9:16 直式|16:9 橫式)$")


PLAT_LABELS = {"Instagram", "Facebook", "Threads（主串）", "Threads（第一則回覆）", "TikTok", "小紅書"}
PLAT_HEAD = "六、各平台貼文"


def plain_segments_html(plain):
    """2026-12-15 使用者指示「每一個分段要能縮小」「9:16 與 16:9 要分開」「六、各平台貼文 也要能複製」：
    總頁每集的純文字裡，9:16 與 16:9 各有一個可見的版本標題；每個分段（1｜0:00–0:05（5 秒）｜近景）可收合（預設收起），
    到空行為止；六、各平台貼文的每個平台（Instagram、Facebook、Threads、TikTok、小紅書）各有一個「複製」按鈕，只複製貼文內文。
    文字不變（複製與搜尋用隱藏的 textarea 原文）。"""
    out, buf, seg, plat, in_plat = [], [], None, None, False
    def flush_plain():
        # 2026-12-20 使用者「手機還是無法複製」：總頁展開後的「置頂留言」原本只有文字、沒有按鈕（按鈕只在隱藏的格式文字裡），
        # 比照與神對話劇本頁，在置頂留言文字下面切開、加「複製置頂留言」按鈕。
        chunk = []
        def emit():
            if chunk and any(x.strip() for x in chunk):
                out.append('<div class="segbody">' + esc_plain("\n".join(chunk)) + '</div>')
            chunk.clear()
        for i, x in enumerate(buf):
            chunk.append(x)
            if i > 0 and buf[i - 1].strip() == "置頂留言" and x.strip():
                emit()
                out.append('<div class="bar pinbar"><button type="button" class="cp pcp" data-text="'
                           + html.escape(x.strip(), quote=True) + '">複製置頂留言</button></div>')
        emit()
        buf.clear()
    def close_seg():
        nonlocal seg
        if seg is not None:
            out.append('<details class="card seg"><summary class="seg-head"><button type="button" class="segcp">複製</button><span class="stitle">' + esc_plain(seg[0]) + '</span></summary>'
                       '<div class="segbody">' + esc_plain("\n".join(seg[1]).strip("\n")) + '</div></details>')
            seg = None
    def close_plat():
        nonlocal plat
        if plat is not None:
            out.append('<div class="plat"><div class="plath"><span>' + esc_plain(plat[0]) + '</span>'
                       '<button type="button" class="cp platcp">複製</button></div>'
                       '<div class="platbody">' + esc_plain("\n".join(plat[1]).strip("\n")) + '</div></div>')
            plat = None
    for line in plain.split("\n"):
        if in_plat:
            if line in PLAT_LABELS:
                close_plat(); plat = (line, []); continue
            if plat is not None:
                plat[1].append(line); continue
            buf.append(line); continue
        if line == PLAT_HEAD:
            close_seg(); flush_plain(); in_plat = True
            out.append('<div class="vhead">' + esc_plain(line) + '</div>')
        elif SEG_HEAD_PLAIN.match(line):
            close_seg(); flush_plain(); seg = (line, [])
        elif VERSION_PLAIN.match(line):
            close_seg(); flush_plain(); out.append('<div class="vhead">' + esc_plain(line) + '</div>')
        elif seg is not None and (not line.strip() or SEC_HEAD_PLAIN.match(line)):
            close_seg(); buf.append(line)
        elif seg is not None:
            seg[1].append(line)
        else:
            buf.append(line)
    close_seg(); close_plat(); flush_plain()
    return "".join(out)


def esc_plain(x):
    return html.escape(x, quote=False)


def index_page(entries):
    nav = ('<div class="top"><a class="back" href="../Assistant.html">‹ 回小乖主頁</a></div>'
           '<nav class="cats" aria-label="劇本分類"><a class="cat" href="../ShenScripts.html">與神對話</a>'
           '<a class="cat on" href="index.html">真誠同行</a></nav>')
    chips = "".join(f'<a class="chip" href="#{ep}" data-target="{ep}">{ep}</a>' for ep, _ in entries)
    jump = ('<nav class="jump" aria-label="快速導覽"><div class="jtools">'
            '<input id="q" type="search" placeholder="搜尋集數或內文，例如 EP03" autocomplete="off">'
            '<button type="button" id="collapse">全部收合</button></div>'
            f'<div class="jrow">{chips}</div><div id="jstat" class="jstat">共 {len(entries)} 集</div></nav>')
    parts = ['<div class="wrap">', nav, '<header><p class="kicker">真誠同行</p><h1>真誠同行劇本全集</h1>',
             '<p class="sub">先問再說、尊重選擇、不給壓力。每集約 57 秒，最新的集數排在最上面。點上方集數可直接跳到該集，也可以搜尋；點標題展開，按「複製全文」即可複製。</p></header>',
             jump]
    esc = lambda x: html.escape(x, quote=False)
    for ep, title in entries:
        segs = EPS[ep][1]
        plain, rich = full_script(ep, title, segs)
        parts.append(f'<details class="item" id="{ep}"><summary>真誠同行 {esc(ep)}｜{esc(title)}</summary>'
                     f'<div class="bar"><button type="button" class="cp">複製全文</button></div>'
                     f'<textarea hidden>{esc(plain)}</textarea><template>{rich}</template>'
                     f'{plain_segments_html(plain)}</details>')
    parts.append('  <div class="note">本系列是陪伴與溝通的分享，不賣產品，也不做任何承諾。</div></div>')
    parts.append(INDEX_JS)
    parts.append(PCP_JS)
    parts.append(SEGCOPY_JS)
    parts.append(PLATCOPY_JS)
    return page("真誠同行｜系列總頁", "\n".join(parts))

# 外星人版：把原 EP08 搬成 EP01，所有資料鍵一併改成 EP01；輸出文字的系列名與播放清單換成外星人版的
if ALIEN_MODE:
    EPS = dict(ALIEN_DATA)
    for k, m in ALIEN_META.items():
        STORY[k] = m["story"]; EP_TAGS[k] = m["tags"]; PIN[k] = m["pin"]; SETTING[k] = ALIEN_SETTING_SIDE if int(k[2:]) >= ALIEN_SIDE_FROM else ALIEN_SETTING
    SEG_CHAR["外星人"] = ALIEN_CHAR
    TWO_SHOT.clear(); TWO_SHOT.update({(ep, n) for ep in EPS for n in range(1, len(EPS[ep][1]) + 1)})

# 不重複說話（2026-12-14 使用者指示「劇本都重複說話」）：同一集台詞不重複；新集的台詞不能和其他集有 6 個字以上相同的片段；
# 各集的開場問句（hook）、這集想說的話（theme）、置頂留言都不能和別集一樣。EP01、EP02 影片已做好，台詞不改、只當比對對象。
REPEAT_LOCKED = {"EP01", "EP02"}
def repeat_check():
    clean = lambda x: "".join(ch for ch in x if unicodedata.category(ch)[0] not in ("P", "Z"))
    lines = {ep: [clean(t) for (_s, k, _w, t) in EPS[ep][1] if k == "line"] for ep in EPS}
    def common(a, b, n=6):
        return next((a[i:i + n] for i in range(len(a) - n + 1) if a[i:i + n] in b), "")
    for ep, ls in lines.items():
        if ep in REPEAT_LOCKED:
            continue
        assert len(set(ls)) == len(ls), f"{ep} 有重複的台詞"
        for i, a in enumerate(ls):
            for j, b in enumerate(ls):
                if i < j and common(a, b, 5):
                    raise AssertionError(f"{ep} 第 {i+1}、{j+1} 段重複說「{common(a, b, 5)}」")
            for other, ols in lines.items():
                if other == ep:
                    continue
                for b in ols:
                    c = common(a, b)
                    assert not c, f"{ep} 第 {i+1} 段和 {other} 重複說「{c}」"
    for key, pick in (("開場問句", lambda e: STORY[e][2]), ("這集想說的話", lambda e: STORY[e][3]), ("置頂留言", lambda e: PIN[e])):
        seen = {}
        for ep in sorted(EPS):
            v = clean(pick(ep))
            assert v not in seen, f"{ep} 的{key}和 {seen.get(v)} 一樣"
            seen[v] = ep
if ALIEN_MODE:
    repeat_check()

def brand(s):
    return s   # 外星人版就是真誠同行，名稱與播放清單照真誠同行

for ep, (title, segs) in EPS.items():
    (OUT / f"{ep}.html").write_text(brand(ep_page(ep, title, segs)), encoding="utf-8")
    print(ep, "ok")

entries = [(ep, EPS[ep][0]) for ep in sorted(EPS, reverse=True)]
(OUT / "index.html").write_text(brand(index_page(entries)), encoding="utf-8")
print("index ok")

# recruit/plans.json：YT 自動上傳讀這份（標題、說明、標記），由上面的劇本資料產生，跟頁面永遠一致
def plans_entry(ep):
    main_title, story, hook, theme, bullets = STORY[ep]
    desc = "\n".join(["關注頻道，每天一則真誠同行。", "覺得有幫助，就分享給需要的朋友，順手按個讚。", hook,
                      f"真誠同行 {ep}，這段對話想告訴你：{theme}", "本集重點："] + ["・" + b for b in bullets] +
                     ["真誠同行播放清單：" + PL_URL, "本系列是陪伴與溝通的分享，不賣產品，也不做任何承諾。", TAGS])
    import social_posts as _sp
    ig, fb, th, thr, _tk = _sp.build(hook, theme, bullets, "", TAGS.split(), "真誠同行播放清單：" + PL_URL)   # IG／Threads 文案（YT 上傳後同步發用）
    return {"title": f"{ep}｜{main_title} {TAGS.split()[0]}", "desc": desc, "tags": ep_tags(ep), "ig": ig, "th": th, "thr": thr, "fb": fb, "xhs": _sp.xhs_copy(hook, theme, bullets, TAGS.split())}

import json
# 已用舊劇本做好影片的集數：YouTube 標題、說明、標記鎖在影片實際內容（tools/recruit_plan_lock.json），9:30 不會改成新劇本的標題。
# 2026-12-15 EP03 影片是舊劇本「外星人問我能不能慢」做的，使用者選劇本頁維持新版（五毒：嗔），所以 EP03 的上架資料鎖舊版。
PLAN_LOCK = json.loads((Path(__file__).parent / "recruit_plan_lock.json").read_text(encoding="utf-8")) if (Path(__file__).parent / "recruit_plan_lock.json").exists() else {}
(OUT / "plans.json").write_text(brand(json.dumps({ep: PLAN_LOCK.get(ep) or plans_entry(ep) for ep in sorted(EPS)}, ensure_ascii=False, indent=1)) + "\n", encoding="utf-8")
print("plans ok")

for f in sorted(OUT.glob("*.html")) + [OUT / "plans.json"]:
    money_check(f.name, f.read_text(encoding="utf-8"))
print("money ok")
