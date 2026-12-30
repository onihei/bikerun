"""主題。すべての曲が、この 2 つの節から作られている。使う音はヨナ抜き (ド レ ミ ソ ラ) だけ。

A 1〜4 小節: 「いま出ました」の話し言葉の高低 (い↑ま・で・ま↑し・た) を、6 度の跳び上がりにした呼びかけ。
  言い終わると 2 拍あく。そこへ、場面ごとに違う楽器が「チリンチリン」と返事をする。
A 5〜6 小節: ミソラ・ソラド・ラドレ・ドレミ。3 つの音の箱を、1 段ずつ上へ積む (せいろ)。
A 7〜8 小節: 積んだ物が、転がり落ちて着地する。
B: 長い音で遠くを見る。A と逆に、上から下へ降りてくる。
"""

A = """
G4q.~ E4e E4e C5q. | A4q~ G4q rh | A4q.~ G4e G4e D5q. | C5q~ A4q rh |
E4e~ G4e~ A4q G4e~ A4e~ C5q | A4e~ C5e~ D5q C5e~ D5e~ E5q | D5q.~ C5e~ A4e~ G4e E4q | D4q E4e~ D4e C4h
"""
B = """
C5h~ E5q D5q | C5q.~ A4e~ A4h | A4h~ C5q A4q | G4q.~ E4e~ E4h |
D4e~ E4e~ G4q A4h | C5e~ D5e~ E5q D5h | E5q.~ D5e~ C5q A4q | D5h. rq
"""

CH_A = 'C6 | C6 | G9 | F6 | C | D7 | G7 | G7 C'
CH_A2 = 'C6 | C6 | Dm7 G7 | F6 | C/E | Am7 D7 | G7 | G7 C'
CH_B = 'Am7 | Fmaj7 | Dm7 | Em7 | Dm7 | Am7 | D7 | G7'
# 同じ節に、短調の和音を付けた物
CM_A = 'Am7 | Am7 | Dm9 | Fmaj7 | Am7 | Dm9 | Em7 | E7sus4 Am7'
CM_B = 'Am7 | Fmaj7 | Dm7 | Em7 | Dm7 | Am7 | Dm9 | E7sus4'
