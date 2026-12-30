"""どの絵を、どの大きさ (m) で、どのページに詰めるか"""
P5 = lambda a, hs: {k: h for k, h in zip(a.split(), hs)}

# 夜に灯る物。黄色いインクの所だけが灯るので (src/gfx/cards.ts の lampOf)、白い照りや、うすい黄の芯は、灰色に死ぬ。
# 詰めるときに、この丸の中の明るい所を、黄色いインクに刷り直す。(まん中 x, y, 半分の幅, 高さ)、絵の大きさを 1 とする。四角なら、うしろに 'box'
LAMPS = {
    'globelamp': [(.5, .122, .42, .066)],
    'citylamp': [(.158, .258, .138, .06), (.845, .258, .138, .06)],
    'pole': [(.172, .367, .046, .019)],
    'beer': [(.097, .137, .03, .026), (.9, .137, .03, .026)],
    'hotel': [(.407, .897, .02, .022), (.72, .897, .02, .022)],
    'gekijo': [(.24, .9, .016, .02), (.757, .9, .016, .02)],
    'radio': [(.315, .903, .014, .018), (.688, .903, .014, .018)],
    'depart': [(.365, .868, .014, .018), (.632, .868, .014, .018)],
    'kissa': [(.365, .76, .018, .03), (.632, .76, .018, .03)],
    'house_a': [(.731, .605, .027, .026)],
    'house_b': [(.607, .537, .02, .017)],
    'inari': [(.38, .75, .025, .045), (.615, .75, .025, .045)],
    'taxi': [(.147, .562, .072, .064), (.862, .562, .072, .064)],
    'taxi_x': [(.862, .57, .07, .07)],
    'st_oden': [(.145, .295, .078, .062), (.87, .295, .078, .062)],
    'st_kumade': [(.135, .3, .078, .062), (.87, .3, .078, .062)],
    'st_amazake': [(.137, .3, .078, .062), (.88, .3, .078, .062)],
    'st_daruma': [(.135, .3, .078, .062), (.875, .3, .078, .062)],
    'st_oden_x': [(.11, .27, .08, .062), (.885, .48, .09, .07)],
    'st_kumade_x': [(.19, .355, .08, .06), (.91, .475, .09, .07)],
    'st_amazake_x': [(.165, .325, .07, .062), (.9, .54, .09, .07)],
    'st_daruma_x': [(.165, .355, .07, .062), (.895, .53, .09, .07)],
    # ぺろり庵の戸と、左の窓。二周めの、雪の夜に灯る
    'shop_soba': [(.472, .77, .155, .1, 'box'), (.107, .67, .035, .115, 'box')],
}

PAGES = {
    # 乗り手。上半身は 3 つの顔を同じ枠で切り、網に割って曲げる (src/gfx/rider.ts)
    'rider': dict(size=(2048, 2048), sheets=[
        *[dict(src=f, by='frame', ppm=1250, k=0.66, names={n: (20, 56, 1004, 1446)}) for f, n in
          [('rider_up_b.png', 'r_up'), ('rider_panic_a.png', 'r_panic'), ('rider_phew.png', 'r_phew')]],
        # こぐ足とペダル (legs.py が、1 枚の絵から切り離す) と、止まって地面についた左足
        dict(src='rider_legs_bare.png', by='frame', ppm=1250, k=0.6, names={'r_leg_l': (76, 385, 420, 1347), 'r_leg_r': (604, 385, 948, 1347)}),
        dict(src='pedal.png', ppm=750, names={'r_pedal': 0.066}),
        dict(src='leg_stand_b.png', ppm=760, names={'r_leg_s': 0.9}),
        dict(src='rider_parts.png', gap=2, ppm=760, by='box', names={'r_bike': (733, 715)}),
        # 前輪。まっすぐ走るあいだは後輪に隠れていて、切ると横にのぞく
        dict(src='bike_front.png', ppm=760, names={'r_front': 0.9}),
        # 影の型 (bikeside.py が線で引く)。画面には出ない
        dict(src='bike_side.png', ppm=300, gap=20, names={'r_side': 1.12}),
    ]),
    'people': dict(size=(2048, 2560), ppm=272, sheets=[
        dict(src='people_a1.png', names=P5('fish wife boy elder lady', [1.68, 1.58, 1.34, 1.6, 1.62])),
        dict(src='people_a2.png', gap=0, names=P5('fish_up wife_up boy_up elder_up lady_up', [2.06, 1.86, 1.72, 2.2, 1.98])),
        dict(src='people_b1.png', names=P5('postman police girl mistress carp', [1.72, 1.74, 1.56, 1.56, 1.66])),
        dict(src='okami.png', names=P5('give_okami give_boy give_cook', [1.6, 1.62, 1.66])),
        dict(src='obst_a.png', names=P5('mikan bin taru sign oke', [0.96, 1.02, 1.0, 1.0, 0.92])),
        dict(src='obst_b2.png', ppm=240, names=P5('cart geta taxi', [1.75, 1.75, 1.6])),
        dict(src='movers_dog.png', names={'dog': 0.78}),
        dict(src='movers_kid.png', names={'kid': 1.36}),
        # 走る 2 コマめ
        dict(src='movers_run2.png', names={'dog_b': 0.76, 'kid_b': 1.38}),
        dict(src='movers_up.png', ppm=250, gap=14, names={'drunk_up': None, 'kid_up': 1.5, 'dog_up': 1.15}),
        dict(src='movers_umb.png', names={'umbrella': 1.72}),
        dict(src='movers_barrel.png', names={'barrel': 0.92}),
        dict(src='tags.png', gap=0, ppm=240, names=P5('tag1 tag2 tag3 tag4 tag5 tag6', [0.5] * 6)),
        dict(src='chalk_ring.png', gap=60, ppm=200, names={'d_ring': 1.24}),
    ]),
    # ぶつけた物の壊れた姿 (_x) と、飛び散るかけら。その町にしか出ない物は、町のページに入れる
    'bust': dict(size=(2048, 1400), ppm=270, sheets=[
        dict(src='bust_a_a.png', gap=2, names=P5('mikan_x bin_x taru_x sign_x oke_x', [0.84, 1.04, 1.02, 0.8, 0.78])),
        dict(src='bust_b.png', ppm=230, gap=4, names=P5('cart_x geta_x taxi_x', [1.7, 1.95, None])),
        dict(src='spill2.png', rows=3, gap=2, ppm=400, names=P5('b_hone b_shinbun b_kan b_ita b_oke b_taga b_shizuku b_nawa b_yuki1 b_yuki2 b_matsu b_take',
             [0.13, 0.17, 0.15, 0.15, 0.14, 0.15, 0.16, 0.14, 0.2, 0.13, 0.26, 0.2])),
    ]),
    # 1 商店街
    'leg1': dict(size=(2048, 2560), ppm=108, sheets=[
        dict(src=f'shop_{n}.png', names={f'shop_{n}': h}) for n, h in
        dict(yaoya=6.0, sakana=6.1, sake=6.0, geta=6.0, toy=6.0, barber=6.0, photo=6.1, kusuri=6.0).items()
    ] + [
    ]),
    # 2 川沿い
    'leg2': dict(size=(2048, 4080), ppm=108, sheets=[
        dict(src='b_kura.png', names={'kura': 5.6}),
        dict(src='b_funayado.png', names={'funayado': 6.2}),
        dict(src='b_nagaya.png', names={'nagaya': 4.4}),
        dict(src='b_senbei.png', names={'senbei': 6.0}),
        dict(src='boats.png', rows=3, gap=1, ppm=120, names=P5('boat_yakata boat_tug boat_barge', [2.5, 3.0, 1.9])),
        dict(src='rail.png', ppm=190, names={'rail': 1.12}),
        # 川ぞいの柳は、横の画面で、目の前まで来る
        dict(src='willow_big.png', ppm=236, names={'willow': 5.6}),
        dict(src='bank.png', rows=2, gap=2, ppm=130, names=P5('bank_a bank_b', [1.15, 1.22])),
        dict(src='bridge.png', ppm=170, gap=2, names=P5('bridge_l bridge_r bridge_stone', [2.3, 2.3, 1.1])),
    ]),
    # 3 坂の町
    'leg3': dict(size=(2048, 2560), ppm=104, sheets=[
        dict(src='b_house_a.png', names={'house_a': 6.0}),
        dict(src='b_house_b.png', names={'house_b': 8.0}),
        dict(src='b_inari.png', names={'inari': 5.4}),
        dict(src='b_yatai_night.png', names={'yatai_house': 5.8}),
        dict(src='hillprops.png', ppm=190, gap=2, names=P5('hinomi globelamp jizo post kadomatsu', [7.0, 3.9, 1.35, 1.36, 1.3]), ppms=dict(hinomi=96, globelamp=130)),
        dict(src='wall_stone.png', ppm=150, names={'wall': 2.6}),
        dict(src='drunk.png', ppm=280, names={'drunk': 1.76}),
        # 歩く 2 コマめ
        dict(src='drunk_b_a.png', ppm=280, names={'drunk_b': 1.76}),
        dict(src='movers_up.png', ppm=250, gap=14, names={'drunk_up': 2.15, 'kid_up': None, 'dog_up': None}),
        dict(src='bust_c_a.png', gap=7, ppm=290, names={'kadomatsu_x': 0.72, 'yukidaruma_x': None}),
        # 坂を下へ転がる樽。3 コマ
        dict(src='barrel_roll.png', gap=1, ppm=300, names=P5('barrel_r1 barrel_r2 barrel_r3', [0.84, 0.84, 0.84])),
    ]),
    # 4 電車通りの、背の高い建物 (leg4 のページに入りきらない分)
    'city': dict(size=(2048, 1100), ppm=84, sheets=[
        dict(src='b_hotel.png', names={'hotel': 11.6}),
        dict(src='b_gekijo.png', names={'gekijo': 10.6}),
        dict(src='b_radio.png', names={'radio': 12.0}),
    ]),
    # 4 電車通り
    'leg4': dict(size=(2048, 4080), ppm=100, sheets=[
        dict(src='b_depart2.png', ppm=84, names={'depart': 11.5}),
        dict(src='b_cinema.png', names={'cinema': 7.6}),
        dict(src='b_kissa.png', names={'kissa': 6.0}),
        dict(src='b_beer.png', names={'beer': 7.6}),
        dict(src='tram.png', ppm=170, names={'tram': 4.4}),
        dict(src='neon.png', ppm=150, gap=1, names=P5('neon_bar neon_moon neon_pachi neon_fish', [2.6, 2.6, 2.6, 2.6])),
        dict(src='citylamp.png', ppm=110, names={'citylamp': 5.4}),
        dict(src='sign_tram.png', ppm=170, names={'sign_tram': 3.3}),
        dict(src='bust_taxi_a.png', ppm=230, names={'taxi_x': 1.64}),
        dict(src='umb_people1.png', ppm=230, gap=0, names=P5('ub_man ub_lady ub_mother ub_boy ub_geisha', [1.98, 1.94, 1.94, 1.86, 1.94])),
        dict(src='umb_people2.png', ppm=230, gap=0, names=P5('ub_man_up ub_lady_up ub_mother_up ub_boy_up ub_geisha_up', [2.0, 1.96, 1.96, 1.9, 1.96])),
        # 歩く 2 コマ。_b = うしろ姿 (先を行く)、_f = 前 (向かってくる)
        dict(src='umb_back.png', rows=2, ppm=186, names=P5('ub_man_b1 ub_lady_b1 ub_boy_b1 ub_geisha_b1 ub_man_b2 ub_lady_b2 ub_boy_b2 ub_geisha_b2',
             [1.98, 1.94, 1.86, 1.94, 1.953, 1.911, 1.85, 1.904])),
        dict(src='umb_front.png', rows=2, ppm=186, names=P5('ub_man_f1 ub_lady_f1 ub_boy_f1 ub_geisha_f1 ub_man_f2 ub_lady_f2 ub_boy_f2 ub_geisha_f2',
             [1.98, 1.94, 1.86, 1.94, 2.0, 1.96, 1.88, 1.96])),
    ]),
    # 5 雪の参道
    'leg5': dict(size=(2048, 4080), ppm=100, sheets=[
        dict(src='toro.png', ppm=170, names={'toro': 2.7}),
        dict(src='torii.png', ppm=100, names={'torii': 9.0}),
        dict(src='sugi.png', ppm=74, names=P5('sugi_a sugi_b tsubaki', [10.0, 10.5, 5.6])),
        dict(src='stalls.png', ppm=170, names=P5('st_oden st_daruma st_amazake st_kumade', [2.7, 2.7, 2.7, 2.7])),
        dict(src='pil1.png', ppm=230, names=P5('p_obaa p_oya p_furi p_kid p_haori', [1.52, 2.0, 1.66, 1.42, 1.72])),
        dict(src='pil2.png', ppm=230, gap=0, names=P5('p_obaa_up p_oya_up p_furi_up p_kid_up p_haori_up', [1.62, 2.1, 1.76, 1.6, 1.8])),
        dict(src='pil3.png', ppm=230, gap=0, names=P5('p_miko p_gaku p_fuku p_dango p_jii', [1.6, 1.68, 1.76, 1.42, 1.6])),
        dict(src='pil4.png', ppm=230, gap=0, names=P5('p_miko_up p_gaku_up p_fuku_up p_dango_up p_jii_up', [1.76, 1.83, 1.76, 1.49, 1.73])),
        dict(src='pil_back.png', rows=2, ppm=210, names=P5('p_furi_b1 p_gaku_b1 p_haori_b1 p_dango_b1 p_fuku_b1 p_furi_b2 p_gaku_b2 p_haori_b2 p_dango_b2 p_fuku_b2',
             [1.66, 1.68, 1.72, 1.42, 1.76, 1.7, 1.71, 1.76, 1.45, 1.79])),
        dict(src='pil_front.png', rows=2, ppm=210, names=P5('p_furi_f1 p_gaku_f1 p_haori_f1 p_dango_f1 p_fuku_f1 p_furi_f2 p_gaku_f2 p_haori_f2 p_dango_f2 p_fuku_f2',
             [1.7, 1.7, 1.75, 1.44, 1.78, 1.728, 1.72, 1.76, 1.44, 1.777])),
        dict(src='snowman.png', ppm=300, names={'yukidaruma': 1.25}),
        dict(src='bust_c_a.png', gap=7, ppm=290, names={'kadomatsu_x': None, 'yukidaruma_x': 0.96}),
        dict(src='bust_st_a.png', gap=4, ppm=165, names=P5('st_oden_x st_daruma_x st_amazake_x st_kumade_x', [3.02, 2.98, 3.02, 3.02])),
    ]),
    # 参道の、除夜の鐘。奥の鐘楼 (引いた・撞いた) と、雪の枝 (積もった・落ちたあと)、落ちる雪・積もった山・つっきった跡
    'bell': dict(size=(2048, 1700), sheets=[
        # お寺の山と、道ばたの「落雪注意」
        dict(src='oyama_b.png', ppm=100, gap=2, names={'oyama': 4.3}),
        dict(src='sign_yuki.png', ppm=170, gap=2, names={'sign_yuki': 3.3}),
        dict(src='shoro_b.png', ppm=110, gap=2, base=0.045, names=P5('shoro_a shoro_b', [3.9, 3.9])),
        dict(src='bough_a.png', rows=2, gap=6, ppm=185, names=P5('bough_a bough_b', [1.78, 1.56])),
        dict(src='avalanche_a.png', gap=22, ppm=190, names=P5('yuki_fall yuki yuki_x', [3.3, 1.62, 1.04])),
    ]),
    # お届け先
    **{f'guest{i}': dict(size=(2048, 960), ppm=h, sheets=[
        dict(src=f'client_{l}1{c}.png', names={f'client{i}': m}),
        dict(src=f'client_{l}2{c}.png', names={f'client{i}_ok': m}),
        # 胸や腰から上だけの客の前に置く、縁台と机
        *([dict(src=f'bench_{b[0]}.png', names={f'bench{i}': b[1]})] if (b := {1: ('yu', 0.65), 3: ('press', 0.9)}.get(i)) else []),
    ]) for i, (l, m, h, c) in enumerate([('a', 3.3, 200, ''), ('b', 3.6, 184, ''), ('c', 3.6, 184, ''), ('d', 3.6, 180, 'c'), ('e', 3.8, 184, '')])},
    # どこにでも立つ物
    'town': dict(size=(2048, 2800), ppm=120, sheets=[
        # 柳は、川の町のページに、もっと大きく入れてある
        dict(src='trees_a.png', names={'willow_': None, 'pine': 5.4, 'cherry': 5.2}),
        dict(src='pole.png', names={'pole': 8.2}),
        dict(src='plates.png', rows=2, gap=0, ppm=170, names=P5('plate0 plate1 plate2 plate3 plate4 plate5 plate6 plate7', [1.0] * 8)),
        dict(src='shop_soba_b.png', ppm=170, names={'shop_soba': 4.8}),
        dict(src='banner.png', ppm=150, names={'banner': 1.75}),
        dict(src='nobori.png', ppm=170, gap=2, names=P5('nobori_uri nobori_ichi nobori_fune nobori_hatsu nobori_ama', [3.5] * 5)),
        dict(src='nobori2.png', ppm=170, gap=2, names=P5('nobori_fuku nobori_unagi nobori_mikan nobori_yu nobori_mochi', [3.5] * 5)),
        dict(src='nobori3.png', ppm=170, gap=2, names=P5('nobori_mamori nobori_daruma nobori_hama nobori_oden', [3.5] * 4)),
        dict(src='give2.png', ppm=260, names=P5('give_okami_up give_boy_up give_cook_up', [1.92, 1.62, 1.94])),
        dict(src='people_b2.png', ppm=250, gap=0, names=P5('postman_up police_up girl_up mistress_up carp_up', [1.74, 1.9, 1.7, 1.74, 1.86])),
    ]),
    # 空に浮く物
    'sky': dict(size=(2048, 2048), ppm=1, sheets=[
        dict(src='clouds.png', rows=5, gap=4, ppm=190, names=P5('cloud_a cloud_b cloud_c cloud_d cloud_e', [1.0, 0.86, 0.86, 0.86, 0.86])),
        dict(src='clouds2.png', rows=3, gap=2, ppm=190, names=P5('cloud_yu1 cloud_yu2 cloud_ame1 cloud_ame2 cloud_yuki1 cloud_yuki2', [0.6, 0.6, 0.95, 0.95, 0.75, 0.75])),
        dict(src='kites.png', ppm=200, gap=2, names=P5('kite_yakko kite_ryu kite_musha kite_tsubame', [2.0, 2.0, 2.0, 1.9])),
        dict(src='sunmoon.png', ppm=210, gap=4, names=P5('sun moon', [2.2, 2.2])),
    ]),
    # 主役まわり
    'cast': dict(size=(2048, 2048), ppm=400, sheets=[
        dict(src='cat_a.png', rows=2, gap=3, ppm=620, names=P5('cat_loaf cat_sit cat_worry cat_low cat_panic cat_phew cat_fly cat_cheer',
             [0.27, 0.42, 0.40, 0.37, 0.46, 0.41, 0.42, 0.48])),
        dict(src='decals.png', rows=2, gap=14, ppm=230, names=P5('d_ken d_manhole d_leaves d_mikan d_puddle d_cat',
             [2.0, 0.72, 0.7, 0.5, 0.8, 0.9])),
        dict(src='fx.png', rows=2, gap=12, ppm=420, names=P5('fx_puff fx_puffw fx_heart fx_sweat fx_stars fx_steam fx_wind fx_bang', [0.42, 0.42, 0.6, 0.34, 0.24, 0.5, 0.3, 0.5])),
        dict(src='fx2.png', rows=2, gap=6, ppm=420, names=P5('fx_burst b_mikan b_letter b_bucket b_lantern b_crane', [0.62, 0.13, 0.16, 0.3, 0.3, 0.2])),
        # 雨の夜の、水しぶき
        # 先のとがった水。車輪と、電車のうしろから飛ぶ。大きいほうは、水たまりに尻もちをついたとき
        dict(src='splash_bits.png', gap=14, ppm=430, names=P5('fx_jet1 fx_jet2 fx_jet3 fx_jet4', [0.42, 0.34, 0.46, 0.42])),
    ]),
    # 走り出してから要る絵。転ぶ・おじぎ・立て札・こぼれる物。町が届いたあとに読む (src/gfx/assets.ts の LATE)
    'fall': dict(size=(2048, 2048), ppm=400, sheets=[
        dict(src='rider_fall.png', ppm=460, names={'rider_fall': 1.12}),
        dict(src='rider_tumble_a.png', ppm=430, gap=2, names={'zori': None, 'rider_tumble': 1.14}),
        dict(src='rider_tumble_a.png', ppm=430, gap=2, names={'zori': 0.3, 'tumble_': None}),
        dict(src='bike_down.png', ppm=400, names={'bike_down': 1.06}),
        dict(src='rider_bow_red.png', ppm=400, names={'rider_bow': 1.74}),
        dict(src='rider_sorry.png', ppm=400, names={'rider_sorry': 1.42}),
        dict(src='stake.png', ppm=330, gap=3, names={'stake': 1.55}),
        dict(src='wreck.png', rows=2, gap=2, ppm=560, names=P5('bowl bowl_l bowl_r shard noodle_heap noodle_fly lid chop',
             [0.15, 0.15, 0.15, 0.1, 0.36, 0.3, 0.08, 0.3])),
        dict(src='splash_big.png', gap=60, ppm=300, names={'fx_crown': 1.15}),
        # 屋台からこぼれる物
        dict(src='spill.png', rows=2, gap=2, ppm=400, names=P5('b_daruma1 b_daruma2 b_daruma3 b_kushi b_daikon b_egg b_choko b_okame b_koban b_tawara',
             [0.27, 0.21, 0.26, 0.34, 0.15, 0.15, 0.15, 0.25, 0.24, 0.2])),
    ]),
}

# くり返して敷く紙・遠くの帯。{名前: (元, 大きさ, 種類)}
#   tile = 四方に継ぎ目なし、strip = 横に継ぎ目なし、far = 余白を切るだけ
TILES = {
    'road': ('road_a.png', 1024, 'tile', (236, 219, 188)),
    't_gutter': ('t_gutter_b.png', 512, 'tile', None),
    't_stone': ('t_stone.png', 1024, 'tile', None),
    't_asphalt': ('t_asphalt.png', 1024, 'tile', None),
    't_setts': ('t_setts_b.png', 512, 'tile', None),
    't_snow': ('t_snow_b.png', 1024, 'tile', None),
    't_planks': ('t_planks.png', 512, 'tile', None),
    't_walk': ('t_walk_b.png', 1024, 'tile', None),
    'far_town': ('far_town.png', 1536, 'far', None),
    # 川は、絵の中の水と石垣を捨てて、家の土台から上だけを使う
    'far_river': ('far_river.png', 1536, 'far', 0.716),
    'far_hill': ('far_hill2.png', 1536, 'far', None),
    'far_city': ('far_city2.png', 1536, 'far', None),
    'far_snow': ('far_snow2.png', 1536, 'far', None),
}

# 画面の部品 (DOM で使う)。{名前: (元, 高さ px)}
UI = {
    'logo': ('logo_perorian_3.png', 620),
    'phone': ('phone.png', 560),
    'phone_set': ('phone_set.png', 520),
    'hand_swipe': ('hand_swipe.png', 300),
    'dawn_fg': ('dawn_fg.png', 900),
    'rider_bow': ('rider_bow_red.png', 640),
    **{w: (w + '.png', 360) for w in 'w_gashan w_otto w_safe w_doka w_ring w_maido w_medetai w_byuu w_yonda w_yoro w_goon w_dosa w_tototo w_uoo w_tsuru w_yurari w_sorori'.split()},
}
# 画面いっぱいの背景。結びの、縦長と横長
UI_BACKS = ['dawn_bg', 'dawn_bg_tall']
# 1 枚の台紙から切り分ける部品。{名前...: 元}
UI_SHEETS = {
    'callers.png': ('caller0 caller1 caller2 caller3 caller4', 420),
    'callers_ok.png': ('happy0 happy1 happy2 happy3 happy4', 420),
    'give2.png': ('okami kozo taisho', 640),
}
