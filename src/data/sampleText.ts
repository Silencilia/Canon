import type { Lang } from './text'
import type { Form } from './types'

/**
 * The words of the sample world. In a body, a blank line starts a new block, `# ` is a
 * heading, `- ` a list, `> ` a quotation, *stars* are italic and **two** are bold.
 * [Ona](ona) links to an entry, and [](ona) does so by its main name. In a place,
 * [cutters](cutter#2) stands for the second group of them there.
 */
export interface Words {
  title: string
  summary?: string
  body?: string
}

/** What the forms of a character say, under the character's id. */
export const FORMS: Record<string, Form[]> = {
  cutter: [
    {
      id: 'cutter-saw',
      texts: {
        en: { title: 'With a saw', mainWeapon: 'A two-handed ice saw as long as its owner.', apparel: 'Waxed coat, thick gloves, and boots wrapped in sacking.', accessory: 'A red rag on the left arm.' },
        zh: { title: '持锯', mainWeapon: '与人等高的双手冰锯。', apparel: '打蜡外套、厚手套，靴子外裹着麻布。', accessory: '左臂系一条红布。' },
      },
    },
    {
      id: 'cutter-lamp',
      texts: {
        en: { title: 'With a lamp', mainWeapon: 'A hooded lamp on a pole.', apparel: 'A short jacket for climbing, and a rope around the waist.', accessory: 'A red rag on the left arm.' },
        zh: { title: '提灯', mainWeapon: '挂在长杆上的带罩提灯。', apparel: '便于攀爬的短外套，腰间系着绳索。', accessory: '左臂系一条红布。' },
      },
    },
  ],
  casimir: [
    {
      id: 'casimir-spare',
      sex: 'male',
      age: '24',
      height: 181,
      weight: 70,
      texts: {
        en: {
          title: 'The spare prince',
          eyes: 'Grey-green',
          hair: 'Dark brown',
          skin: 'Fair, with a summer tan',
          personality: 'Courteous, a little idle, happiest when nobody is looking at him.',
          mainWeapon: 'A slim court sword with a silver guard, worn because it is expected.',
          apparel: 'A long midnight-blue coat with room inside for a bird, over evening clothes.',
          accessory: 'A plain signet ring, one size too large.',
          other: 'Counts stairs under his breath when he forgets himself.',
        },
        zh: {
          title: '多余的王子',
          eyes: '灰绿',
          hair: '深棕',
          skin: '白皙，带着夏天晒过的颜色',
          personality: '彬彬有礼，有点懒散，没人看着他的时候最自在。',
          mainWeapon: '一把细长的宫廷佩剑，银护手，佩着只因为该佩。',
          apparel: '午夜蓝长外套，里面藏得下一只鸟，内穿晚装。',
          accessory: '一枚朴素的印戒，大了一号。',
          other: '一不留神就会小声数台阶。',
        },
      },
    },
    {
      id: 'casimir-king',
      sex: 'male',
      age: '24',
      height: 181,
      weight: 58,
      texts: {
        en: {
          title: 'The thawed king',
          eyes: 'Grey-green',
          hair: 'Dark brown',
          skin: 'Very pale from the ice',
          personality: 'Very frightened, and so quiet about it that people take it for authority.',
          apparel: 'A borrowed Warden’s jumper and a grey blanket. The blue coat is still drying.',
          accessory: 'A jackdaw on his shoulder.',
        },
      },
    },
  ],
}

/** What has no Chinese here shows its English as a hint, and is there to try Translate on. */
export const WORDS: Record<string, { en: Words } & Partial<Record<Lang, Words>>> = {
  start: {
    en: {
      title: 'Start here',
      body: `This is a sample world, for looking around in and taking apart. Nothing you do to it can break anything, and you can delete it when you are done.

# The idea

Three hundred years ago, a country froze in a single night with everyone in it. Now the ice is melting, and the people inside it are still alive. They would like their houses back.

# Things to try

- Open [](ona). Read her dates, then find her on **Timeline**. She is older than she thinks.
- On **Relations**, turn secrets on and off. Then move the slider to before the winter and see who served whom.
- Open [](claim) and change its start. The relations that begin with it move too.
- In **Story**, open the scene called *Who knows the fever?* and see what Canon noticed about it.
- On **Places**, open [](shelf). Everyone its description links to stands beside it, and **Copy text** takes them all along as one prompt.
- Switch to 中文 above any page. Every text has its own Chinese version, except a few left blank for you to write or translate.
- Type part of a name in the line below, such as Pel, and press Tab. Type @ to search every entry.

# One loose end

Canon also spots names that nobody has linked. This line mentions Ilka Moth in plain text, and there is a button under this page to link it.`,
    },
    zh: {
      title: '从这里开始',
      body: `这是一个示例世界，供你随意翻看和拆解。怎么改都不会弄坏什么，看完了可以直接删除。

# 设定

三百年前，一个国家在一夜之间连同所有人一起冻住了。如今冰在融化，冰里的人却还活着，而且想要回自己的房子。

# 可以试试

- 打开[](ona)，看看她的日期，再到**时间线**上找到她。她的年纪比她自己以为的要大。
- 在**关系**页打开和关闭秘密，再把滑块拖到寒冬之前，看看当时谁效力于谁。
- 打开[](claim)，改一改开始日期。由它开始的关系也会跟着移动。
- 在**故事**页打开《谁认得这种热病？》，看看 Canon 发现了什么。
- 在**地点**页打开[](shelf)。描述中链接的每个人都会列在旁边，点击**复制文本**可以把他们一起复制成一段提示词。
- 在任意页面上方切换到 English。每段文字都有各自独立的英文版本。有几处中文特意留空，供你书写或翻译。
- 在下面一行输入名字的一部分，例如“格蕾”，然后按 Tab。输入 @ 可以搜索所有条目。

# 一处遗漏

Canon 还会找出没有链接的名字。这一行用普通文字提到了伊尔卡·莫斯，页面下方有按钮可以把它链接起来。`,
    },
  },

  // Characters

  ona: {
    en: {
      title: 'Ona Sedge',
      summary: 'Cuts people out of the ice for a living, and is good at being the first face they see.',
      body: `Ona is the best sawyer in the [Fourth Crew](crew), which she puts down to patience and [Pell](pell) puts down to nerves. She can hear where the ice is hollow. She has brought out sixty-one people and remembers what each of them asked first.

She was raised in the [Drying House](drying) by whoever was on shift, and believes her parents were ferry people who drowned. [Greta Holm](greta) told her so when she was seven, and has not mentioned it since.

# What she does not know

She was not born after the thaw. The [Wardens](wardens) cut her out of the ice at a few weeks old, the first living thing they ever found, and she is the daughter of [Sabine Orre](sabine).

# Voice

Dry, practical, kind by way of tasks. Asks a question and then does something with her hands so that nobody has to answer quickly.`,
    },
    zh: {
      title: '欧娜·塞奇',
      summary: '以从冰里锯人为生，很擅长做别人醒来看到的第一张脸。',
      body: `欧娜是[第四队](crew)最好的锯冰手。她说是因为有耐心，[佩尔](pell)说是因为紧张。她听得出冰层哪里是空的。她救出过六十一个人，记得每个人醒来问的第一句话。

她在[烘房](drying)长大，谁当班就由谁带。她以为自己的父母是淹死的摆渡人。这是她七岁那年[格蕾塔·霍尔姆](greta)告诉她的，此后再没提过。

# 她不知道的事

她并不是融冰之后出生的。[融冰卫](wardens)把才几周大的她从冰里锯了出来，她是他们找到的第一个活物，也是[萨宾·奥尔](sabine)的女儿。

# 说话方式

话少，务实，用做事来表达善意。问完问题就找点活干，免得对方觉得必须马上回答。`,
    },
  },
  pell: {
    en: {
      title: 'Pell Moth',
      summary: 'Drives a walking engine as if it could be hurt, and has a sister he does not talk about.',
      body: `Pell keeps [Old Patience](patience) running on spare parts, bacon fat and conversation. He grew up in the [Free Towns](towns) and came north at sixteen, because the Wardens fed people.

He signs his name with a flourish on everything except the form that asks for next of kin. The forger the Wardens have been hunting for two years is his sister, [Ilka](ilka), and he has known since the first false paper. She never could draw a straight seven.`,
    },
    zh: {
      title: '佩尔·莫斯',
      summary: '开步行机时总怕把它弄疼，还有个从不提起的姐姐。',
      body: `佩尔靠旧零件、熏肉油和聊天维持着[老伙计](patience)的运转。他在[自由诸镇](towns)长大，十六岁北上，因为融冰卫管饭。

他签名总爱拖个花哨的尾巴，唯独“直系亲属”那张表例外。融冰卫追查了两年的伪造者，正是他姐姐[伊尔卡](ilka)。从第一张假证件起他就知道了，因为她从来写不直一个“7”。`,
    },
  },
  greta: {
    en: {
      title: 'Greta Holm',
      summary: 'Founded the Wardens and has led them ever since. She burned down her own hospital, and nobody has asked the right question about it.',
      body: `Greta was a bargeman’s daughter who walked up to the ice with a saw because everybody else was arguing about it. Twenty-six years later she commands four hundred people and still sharpens the saw herself.

She was married to [Emil Rask](emil), the Wardens’ doctor. He died in the [fire](fire) with ten patients. She says it was a faulty stove.

It was not a stove. The [red fever](fever) had woken along with the people who carried it, Emil had caught it, and he asked her to shut the door. She has let the thaw go on for seven years without telling anyone what may be in it.

> If I tell them, they will stop digging. There are eleven thousand people still in there.`,
    },
    zh: {
      title: '格蕾塔·霍尔姆',
      summary: '创立并一直领导着融冰卫。她烧掉了自己的医院，却没有人问对问题。',
      body: `格蕾塔是船夫的女儿。当年所有人都在为冰争论不休，她提着锯子就走了过去。二十六年后，她手下有四百人，锯子仍然自己磨。

她的丈夫是融冰卫的医生[埃米尔·拉斯克](emil)，和十名病人一起死于那场[大火](fire)。她说是炉子出了故障。

不是炉子。[赤热病](fever)随着带病的人一起醒了过来，埃米尔也染上了，是他要她把门关上的。七年来她任由融冰继续，从未告诉任何人冰里可能有什么。

> 说出来，他们就不挖了。可里面还有一万一千人。`,
    },
  },
  emil: {
    en: {
      title: 'Emil Rask',
      summary: 'The doctor who learned how to wake people from the ice. He died in the fire at the Drying House.',
      body: `Before Emil, two in three of the people cut from the ice died within the hour. He was the one who sat up with the third, wrote down what had been different, and turned it into the [slow waking](waking-method).

His list of answers to what people ask on waking still hangs above the basin. The last line, in another hand, reads *It was a stove.*`,
    },
    zh: {
      title: '埃米尔·拉斯克',
      summary: '是他弄懂了如何让人从冰中醒来。死于烘房大火。',
      body: `在埃米尔之前，从冰里救出的人有三分之二活不过一个钟头。是他整夜守着剩下的那一个，记下不同之处，最后整理成了[缓醒法](waking-method)。

他写的那张清单至今还挂在水盆上方，列着人们醒来常问的问题该怎么答。最后一行是另一个人的笔迹：*是炉子出了故障。*`,
    },
  },
  ilka: {
    en: {
      title: 'Ilka Moth',
      summary: 'Forges proof of identity for people whose every witness has been dead for three centuries.',
      body: `The [Right of Return](right) asks a person to prove who they were. Most cannot, because the ice kept them and not their paperwork. Ilka sells them the paperwork.

She charges the rich a great deal and the poor a story, which she writes down and keeps. By now she has the best history of [Hallin](hallin) in existence and no way to publish it.

About one in nine of her clients is lying to her. She can always tell, and she makes those papers slightly wrong.`,
    },
    zh: {
      title: '伊尔卡·莫斯',
      summary: '替那些证人都已死了三百年的人伪造身份证明。',
      body: `[归还权](right)要求人证明自己是谁。大多数人证明不了，因为冰留住了他们，却没留住他们的文书。伊尔卡卖的就是文书。

她向有钱人收高价，向穷人收一个故事，写下来存好。如今她手上有世上最完整的[哈林](hallin)史，却没办法出版。

大约每九个客人里就有一个在骗她。她总看得出来，给这种人的证件会故意做错一点点。`,
    },
  },
  sabine: {
    en: {
      title: 'Sabine Orre',
      summary: 'Court astronomer of Hallin. She asked the winter for help, and it said yes.',
      body: `Sabine kept the [almanac](almanac) at [Orrery House](orrery) and was right about eclipses. When the [red fever](fever) reached the capital she had a daughter eight weeks old and no husband left. She climbed to the roof and made an offer to the only thing she knew that had never lost anyone.

The [Hush](hush) asked for the child. Sabine gave it everybody else.

# Still open

- Her body has not been found. Is she in the ice, or was she spared it?
- Has she been awake the whole time?
- Would she do it again? *(Yes.)*`,
    },
    zh: {
      title: '萨宾·奥尔',
      summary: '哈林的宫廷天文官。她向寒冬求助，寒冬答应了。',
      body: `萨宾在[星仪堂](orrery)编修[历书](almanac)，日食从没算错过。[赤热病](fever)传到都城时，她刚失去丈夫，女儿才八周大。她爬上屋顶，向她所知唯一从不失去任何人的存在开了个价。

[寂主](hush)要那个孩子。萨宾把其他所有人都给了它。

# 尚未决定

- 她的遗体一直没找到。她是在冰里，还是被放过了？
- 这三百年她是不是一直醒着？
- 重来一次她还会这么做吗？*（会。）*`,
    },
  },
  casimir: {
    en: {
      title: 'Casimir Hallin',
      summary: 'Went up the stairs of Orrery House a spare prince, and came down three hundred and twenty-five years later as the king.',
      body: `Third in line and glad of it, Casimir was on the stairs of [Orrery House](orrery) because he was fond of [Sabine Orre](sabine) and worried about her. Everyone ahead of him in the succession has since been found, and none of them woke.

He is twenty-four, courteous and very frightened. He has noticed that when he is frightened, people take it for authority.

By the [Right of Return](right), every street in [Askeford](askeford) is his until somebody proves otherwise. He has not decided whether he wants it. He has noticed that nobody asks.`,
    },
    zh: {
      title: '卡西米尔·哈林',
      summary: '走上星仪堂的楼梯时，他是个多余的王子。三百二十五年后走下来，他成了国王。',
      body: `他是第三顺位，并且乐得如此。那晚他会在[星仪堂](orrery)的楼梯上，是因为他敬重[萨宾·奥尔](sabine)，也替她担心。排在他前面的人后来都找到了，没有一个醒来。

他二十四岁，彬彬有礼，怕得厉害。他发现自己一害怕，旁人就以为那是威严。

按[归还权](right)，[阿斯克渡](askeford)的每条街都是他的，除非有人能证明不是。他还没想好要不要。他也发现，没有人问过他。`,
    },
  },
  dorrit: {
    en: {
      title: 'Dorrit Vane',
      summary: 'A miller who woke to find her children three centuries dead and a stranger living in the mill.',
      body: `Dorrit had sent her two boys south with a cousin on the day before the winter. They lived, grew old and died in the [Free Towns](towns), and she has met some of their great-great-grandchildren, who were polite.

She started the [Claimants](claimants) with a kitchen table and a list of names. She wants a mill, a vote and an apology, in that order. She did not start it to put a king back, and she is the only one in the room who tells [Casimir](casimir) when he is being foolish.`,
    },
    zh: {
      title: '多丽特·韦恩',
      summary: '磨坊主。醒来时，她的孩子已死了三百年，磨坊里住着陌生人。',
      body: `寒冬降临的前一天，多丽特把两个儿子托给表亲带去了南方。他们活了下来，在[自由诸镇](towns)终老。她见过几个玄孙，都很有礼貌。

她靠一张厨房餐桌和一份名单拉起了[归还派](claimants)。她要一座磨坊、一张选票和一句道歉，先后不能乱。她做这些不是为了扶国王复位。屋里只有她会在[卡西米尔](casimir)犯傻时直说。`,
    },
  },
  hush: {
    en: {
      title: 'The Hush',
      summary: 'The winter, or whatever it is that the winter does the bidding of. It keeps what it is given.',
      body: `It has no temple in [Hallin](hallin), because nobody there thought of it as a god. It was the pause after snowfall. Children were told not to answer it.

The Hush is not cruel. It cannot see the difference between saving a thing and stopping it, and it is honestly puzzled that people want to be let out.

# Rules for writing it

- It never lies.
- It never speaks first.
- It speaks only in words it has already heard someone say.`,
    },
    zh: {
      title: '寂主',
      summary: '就是寒冬，或者是寒冬听命的那个东西。交给它的，它都会留着。',
      body: `[哈林](hallin)没有它的神庙，因为没人把它当神。它是雪停之后的那一阵静。大人会告诉孩子，不要应声。

寂主并不残忍。它分不清“救下”和“停住”，对于人们想出来这件事，它是真心感到困惑。

# 描写规则

- 它从不说谎。
- 它从不先开口。
- 它只会用听别人说过的话来说话。`,
    },
  },
  bracken: {
    en: {
      title: 'Bracken',
      summary: 'The king’s old hound. It thawed, but its heart never started again, and it does not seem to need it.',
      body: `Bracken came out of the ice on its own feet. It walks the edge of [the ice shelf](shelf) at dusk, the size of a pony now, with frost where its eyes were. It has killed two sawyers and led four lost ones home, and nobody can say what decides it.

It will not go near [Casimir](casimir), who used to feed it under the table. It lies down at the exact distance from which it can still hear him.`,
    },
  },
  tuppence: {
    en: {
      title: 'Tuppence',
      summary: 'A tame jackdaw that repeats what it heard on the last night of summer.',
      body: `Tuppence belonged to [Sabine Orre](sabine) and was found inside [Casimir](casimir)’s coat. Jackdaws repeat what is said with feeling, and nothing has ever been said near this one with more feeling than on that night.

So far it has said *Mind the step*, *Take the rest*, and somebody’s name, over and over, too fast to catch. It says the last one only when [Ona](ona) is in the room.`,
    },
    zh: {
      title: '两便士',
      summary: '一只驯养的寒鸦，会复述夏季最后一夜听到的话。',
      body: `两便士是[萨宾·奥尔](sabine)养的，被发现时藏在[卡西米尔](casimir)的外套里。寒鸦会学人动情时说的话，而它身边从没有过比那一夜更动情的话。

到目前为止，它说过“小心台阶”，说过“其他的都拿去”，还反复念过一个名字，快得听不清。只有[欧娜](ona)在场时，它才会念那个名字。`,
    },
  },

  // Places

  askeford: {
    en: {
      title: 'Askeford',
      summary: 'A river city with two sets of owners.',
      body: `The old capital stood in the ice for three centuries with the washing still on its lines. When it melted, people from the south moved into the empty houses, aired them, and had children in them. Then the first owners began to wake up.

Doors in Askeford often have two names painted on them. In good streets they are side by side. In bad ones the lower name has been scratched out.`,
    },
    zh: {
      title: '阿斯克渡',
      summary: '一座有两批主人的河畔城市。',
      body: `旧都在冰里立了三百年，绳子上还晾着衣服。冰化之后，南边的人搬进空房子，开窗通风，在里面生儿育女。然后，最早的主人开始醒来。

阿斯克渡的门上常漆着两个名字。在和气的街上，两个名字并排写着。在不和气的街上，下面那个被刮掉了。`,
    },
  },
  cutter: {
    en: {
      title: 'Ice cutter',
      summary: 'Anyone who works the foot of the ice for the Wardens. The pay is good, and most last three winters.',
      body: `Cutters wear what keeps out water, not what looks alike, so no two are dressed the same. All of them have a red rag tied to the left arm, to be found by if the wall comes down.`,
    },
    zh: {
      title: '凿冰工',
      summary: '在冰架脚下替融冰卫干活的人。报酬不错，多数人只干得了三个冬天。',
      body: `凿冰工穿的是能挡水的衣服，不求一致，所以没有两个人打扮相同。但每个人左臂上都系着一条红布，万一冰墙塌了，好让人找到。`,
    },
  },
  drying: {
    en: {
      title: 'The Drying House',
      summary: 'Where the Wardens bring the people they cut out. Once a laundry, then a hospital, then a ruin, now a hospital again.',
      body: `Nine rooms around one chimney, each a little warmer than the last. A sleeper is moved one door along every day, and wakes in the ninth room, which has a window.

The south wall is newer than the others. It was rebuilt after the [fire](fire).`,
    },
    zh: {
      title: '烘房',
      summary: '融冰卫安置获救者的地方。先是洗衣房，后来是医院，再后来是废墟，如今又是医院。',
      body: `九个房间围着一根烟囱，一间比一间暖一点。沉睡的人每天挪过一道门，在第九间醒来，那一间有窗。

南墙比其他几面新，是[大火](fire)之后重砌的。`,
    },
  },
  orrery: {
    en: {
      title: 'Orrery House',
      summary: 'The royal observatory. The last roof to freeze, and the last to come out of the ice.',
      body: `A round tower in the park north of [Askeford](askeford), with a brass model of the heavens filling its top floor. The model stopped at eleven minutes to midnight. Everything else in the country stopped at midnight, and nobody has yet explained the eleven minutes.`,
    },
    zh: {
      title: '星仪堂',
      summary: '王家天文台。最后一个冻住的屋顶，也是最后一个露出冰面的。',
      body: `[阿斯克渡](askeford)北面园林里的一座圆塔，顶层整个被一架黄铜天象仪占满。天象仪停在午夜前十一分钟，而全国其他一切都停在午夜。这十一分钟，至今没人能解释。`,
    },
  },
  shelf: {
    en: {
      title: 'The Ice Shelf',
      summary: 'The edge of what is left of the winter. It moves north by a quarter of a mile each year.',
      body: `A blue wall eighty feet high, loud in the daytime and silent at night. The [Fourth Crew](crew) works its foot with saws and lamps. On clear mornings you can see a village in it, about two hundred yards back, with a woman at a well.

# On a working morning

- In front, four [cutters](cutter) saw a block free along a chalked line. Meltwater runs over their boots.
- To the left, more [cutters](cutter#2) stand on ladders and hold their lamps against the ice, looking for shapes.
- By the sledge on the right, [Greta Holm](greta) checks a crate of [](salts) and does not look up.

They will reach her in the autumn.`,
    },
    zh: {
      title: '冰架',
      summary: '残存寒冬的边缘，每年向北退四分之一英里。',
      body: `一堵八十英尺高的蓝墙，白天轰响，夜里无声。[第四队](crew)提着灯和锯子在墙脚干活。晴朗的早晨，能看见冰里大约两百码深处有个村子，井边站着一个女人。

# 开工的早晨

- 前景：四名[凿冰工](cutter)沿着粉笔线锯下一块冰，融水漫过他们的靴子。
- 左侧：另一些[凿冰工](cutter#2)站在梯子上，把提灯贴近冰面，寻找里面的影子。
- 右侧的雪橇旁：[格蕾塔·霍尔姆](greta)正在清点一箱[暖盐](salts)，头也不抬。

到秋天就能挖到她了。`,
    },
  },

  // Groups

  wardens: {
    en: {
      title: 'The Thaw Wardens',
      summary: 'Four hundred people with saws, lamps and a rule: nobody is left in because of who they were.',
      body: `The Wardens dig, warm, feed and register everyone they find. They take no side about what happens afterwards, which was easier when there were fewer people to have sides.

- **First to Third Crews** hold the roads and the river.
- **[Fourth Crew](crew)** works the [face of the ice](shelf).
- **The House** runs the [Drying House](drying).`,
    },
    zh: {
      title: '融冰卫',
      summary: '四百个人，带着锯子和灯，守着一条规矩：不因为一个人是谁就把他留在冰里。',
      body: `找到的每一个人，融冰卫都负责挖出、焐暖、喂饱、登记。之后的事他们不站队。在人还少、队还不多的时候，这比较容易。

- **第一至第三队**守道路和河道。
- **[第四队](crew)**负责[冰墙](shelf)。
- **内务组**管理[烘房](drying)。`,
    },
  },
  crew: {
    en: {
      title: 'The Fourth Crew',
      summary: 'The Wardens who work the face of the ice, with one walking engine between them.',
      body: `Eleven sawyers, a cook and [Old Patience](patience). New members are asked one question, which is what they would want to be told first. There is no wrong answer, but people who say *the truth* are given extra training.`,
    },
    zh: {
      title: '第四队',
      summary: '在冰墙前干活的融冰卫，全队共用一台步行机。',
      body: `十一个锯冰手，一个厨子，外加[老伙计](patience)。新来的人只会被问一个问题：你醒来时最想先听到什么？没有错误答案，不过回答“真相”的人要多受些训练。`,
    },
  },
  towns: {
    en: {
      title: 'The Free Towns',
      summary: 'The country that refugees from the winter built in the south, and now the landlord of the north.',
      body: `Nineteen towns that share a coinage, a small army and a dislike of kings. Their grandparents’ grandparents walked out of [Hallin](hallin) with what they could carry. They feel that they have paid for the north already.`,
    },
    zh: {
      title: '自由诸镇',
      summary: '逃离寒冬的人在南方建起的国家，如今成了北方的房东。',
      body: `十九座城镇，共用一种货币、一支小军队，以及对国王的反感。他们祖辈的祖辈带着背得动的东西走出[哈林](hallin)。在他们看来，北方这笔账早就付清了。`,
    },
  },
  hallin: {
    en: {
      title: 'The Kingdom of Hallin',
      summary: 'Ended at midnight on the last day of summer. Its last subjects are still arriving.',
      body: `A river kingdom, vain about its clocks. It ruled the north for three centuries from [Askeford](askeford), then lay under the ice for three more. Whether it has ended is a matter now before the magistrates.`,
    },
    zh: {
      title: '哈林王国',
      summary: '在夏季最后一天的午夜终结。它最后的子民仍在陆续抵达。',
      body: `一个以钟表自傲的河畔王国。它以[阿斯克渡](askeford)为都，统治北方三百年，又在冰下躺了三百年。它究竟算不算灭亡，目前正由地方法官审理。`,
    },
  },
  claimants: {
    en: {
      title: 'The Claimants',
      summary: 'Returned people who want back what the ice took. They do not agree on how much of it.',
      body: `Dorrit’s half wants homes and work. The other half has started calling [Casimir](casimir) *Majesty* and standing up when he comes in. They still meet in the same room, on different evenings.`,
    },
    zh: {
      title: '归还派',
      summary: '一群归来者，想要回被冰夺走的东西，但对要回多少意见不一。',
      body: `一半人跟着多丽特，要的是住处和活计。另一半人已经开始称[卡西米尔](casimir)为“陛下”，见他进门就起立。两拨人还在同一间屋里开会，只是不在同一晚。`,
    },
  },
  keepers: {
    en: {
      title: 'The Lamp-Quenchers',
      summary: 'Believers who put out the Wardens’ lamps at night, so that the ice may keep who it has.',
      body: `They are gentle people and will tell you so. They hold that nobody in the ice is suffering, that everybody outside it is, and that the arithmetic is simple. Many of them have family in there, and visit.`,
    },
    zh: {
      title: '熄灯人',
      summary: '一群信徒，夜里熄灭融冰卫的灯，好让冰留住它已有的人。',
      body: `他们性情温和，也会这样告诉你。他们认为冰里没有人受苦，冰外人人受苦，这笔账很好算。他们中许多人有亲人在冰里，时常去探望。`,
    },
  },

  // Artifacts

  almanac: {
    en: {
      title: 'The Last Almanac',
      summary: 'Sabine’s record of the sky, complete to the final evening, with one page cut out.',
      body: `The entry for the last day gives the weather, the moon and the number of dead. The next page was removed with a small sharp knife. The page after that is blank except for the marks of a pen pressed hard, and [Ona](ona) has not yet thought to hold it up to the light.`,
    },
    zh: {
      title: '末代历书',
      summary: '萨宾的天象记录，完整记到最后一个傍晚，其中一页被裁掉了。',
      body: `最后一天的条目记着天气、月相和死亡人数。下一页被人用锋利的小刀裁走了。再下一页是空白的，只留着用力书写压出的痕迹。[欧娜](ona)还没想到要把它举到灯前看看。`,
    },
  },
  saw: {
    en: {
      title: 'Kindly',
      summary: 'Ona’s ice saw. The blade is warm, so that the first touch is not a cold one.',
      body: `Made by the Wardens’ smith to [Emil Rask](emil)’s design, with a channel for hot oil behind the teeth. The name was a joke about how he asked for things. It was meant for him, and [Greta](greta) gave it to [Ona](ona) after the [fire](fire) without a word about why.`,
    },
    zh: {
      title: '温言',
      summary: '欧娜的冰锯。锯身是温的，免得给人的第一下触碰是冷的。',
      body: `由融冰卫的铁匠按[埃米尔·拉斯克](emil)的设计打造，锯齿后面有一道走热油的细槽。这名字是拿他求人办事时的口气开的玩笑。锯子本是给他做的，[大火](fire)之后[格蕾塔](greta)把它交给了[欧娜](ona)，没说为什么。`,
    },
  },
  salts: {
    en: {
      title: 'Warming salts',
      summary: 'Packed around a sleeper’s hands and feet from the third day. Every sawyer smells of them.',
    },
  },
  patience: {
    en: {
      title: 'Old Patience',
      summary: 'A six-legged walking engine that carries sleepers down from the ice without waking them.',
      body: `Built to haul timber, and rebuilt by [Pell](pell) to walk so smoothly that a full cup on its deck will not spill. It has a top speed of *eventually*. Eight sleepers can lie in the cradle under its lamp.

It has begun to stop, without being told to, beside places where someone is buried in the ice. Pell has not reported this.`,
    },
    zh: {
      title: '老伙计',
      summary: '一台六条腿的步行机，能把沉睡的人从冰上驮下来而不惊醒他们。',
      body: `原本是运木头的，经[佩尔](pell)改造后，走起来稳得连甲板上的满杯水都不会洒。它的最高速度是“总会到的”。灯下的吊床能躺八个沉睡的人。

最近它开始自己停下来，停的地方，冰里总埋着人。佩尔没有上报这件事。`,
    },
  },

  // Ideas

  right: {
    en: {
      title: 'The Right of Return',
      summary: 'Whoever wakes and gives their name within a year may reclaim what was theirs, unless someone has lived on it for twenty-five years.',
      body: `It was written when forty people had woken, and everyone thought there might be a hundred more.

[Askeford](askeford) was resettled in the fifth year of the thaw. On the first day of the thirtieth, the city passes to those who live in it. Until then it belongs to whoever can prove that they owned it, and that now includes [a king](casimir).`,
    },
    zh: {
      title: '归还权',
      summary: '醒来后一年内报上姓名的人，可以要回原属于自己的东西，除非已有人在那里住满二十五年。',
      body: `订立时只有四十个人醒来，大家以为最多再来一百个。

[阿斯克渡](askeford)在融冰第五年重新有人居住。到第三十年的第一天，这座城就归住在里面的人所有。在那之前，谁能证明自己拥有过它，它就是谁的。如今，这也包括[一位国王](casimir)。`,
    },
  },
  fever: {
    en: {
      title: 'The red fever',
      summary: 'The plague that was killing Hallin before the winter stopped it. It was stopped, not cured.',
      body: `Heat, a red line along the jaw, then sleep. It took one in five in its first summer. Nobody living has seen it, and the only doctor who [recognised it](fire) is dead.`,
    },
    zh: {
      title: '赤热病',
      summary: '寒冬来临之前正在毁灭哈林的瘟疫。它只是被停住了，并没有被治好。',
      body: `先是发热，下颌浮出一道红线，然后昏睡。头一个夏天就带走了五分之一的人。活着的人都没见过它，唯一[认出它](fire)的医生已经死了。`,
    },
  },
  'waking-method': {
    en: {
      title: 'The slow waking',
      summary: 'Nine days, nine rooms, and somebody talking on the last of them.',
      body: `- **Days one to three:** dark, still, and barely above freezing.
- **Days four to eight:** one room warmer each day, with [warming salts](salts) at the hands and feet.
- **Day nine:** a window, and a voice.

Skipping a day kills. Skipping the voice does not, but those people tend to go back to the ice and stand looking at it.`,
    },
    zh: {
      title: '缓醒法',
      summary: '九天，九个房间，最后一天要有人说话。',
      body: `- **第一至第三天：**黑暗、静置，温度刚过冰点。
- **第四至第八天：**每天换到暖一点的房间，手脚敷上[暖盐](salts)。
- **第九天：**一扇窗，和一个人的声音。

少一天会死人。少了声音不会，但那些人往往会走回冰边，站在那里望着它。`,
    },
  },
  stillness: {
    en: {
      title: 'The Stillness',
      summary: 'The faith that the winter was a mercy. It counts time in breaths of seven years.',
      body: `It began among refugees who could not bear to think of the people they had left behind, and decided that those people were all right. Its one prayer is to stand in the snow and say nothing for as long as you can.

*They may not be wrong about everything. Someone should say so in the story.*`,
    },
    zh: {
      title: '静默信仰',
      summary: '相信寒冬是一种慈悲。以七年为一“息”来计时。',
      body: `它起于逃难的人。他们不忍去想留在身后的那些人，于是认定那些人都好好的。唯一的祷告是站在雪里，尽可能久地不出声。

*他们未必全错。故事里应该有人说出这一点。*`,
    },
  },

  // Events

  ford: {
    en: { title: 'The first houses at the ford', summary: 'Somebody notices that the river can be crossed here, and stays.' },
    zh: { title: '渡口的第一批房屋', summary: '有人发现河水在这里可以蹚过去，就住了下来。' },
  },
  crowning: {
    en: { title: 'The crowning at the ford', summary: 'Hallin begins. The first king has the first public clock built, and it runs four minutes fast.' },
    zh: { title: '渡口加冕', summary: '哈林王国建立。首任国王修建了第一座公共大钟，它快了四分钟。' },
  },
  plague: {
    en: { title: 'The red summers', summary: 'Three years of fever. One in five dead, and then two in five.' },
    zh: { title: '赤夏之年', summary: '三年热病。先是五分之一的人死去，后来是五分之二。' },
  },
  bargain: {
    en: {
      title: 'The bargain on the roof',
      summary: 'Sabine asks the winter to stop the fever. It stops everything.',
      body: `The scene *Take the rest* tells this from [Sabine](sabine)’s side. The world knows only that the winter came in one night. It does not know that anybody asked for it.`,
    },
    zh: {
      title: '屋顶上的交易',
      summary: '萨宾请求寒冬止住热病。它把一切都止住了。',
      body: `《其他的都拿去》这一场从[萨宾](sabine)的视角写了经过。世人只知道寒冬在一夜之间降临，不知道是有人求来的。`,
    },
  },
  winter: {
    en: { title: 'The Long Winter', summary: 'Three hundred years of ice over the north. For those inside it, one night.' },
    zh: { title: '漫长寒冬', summary: '冰封北方三百年。对冰里的人来说，只是一夜。' },
  },
  'stillness-founded': {
    en: { title: 'The first silence', summary: 'Refugees gather at the edge of the ice and find that not speaking helps.' },
  },
  drip: {
    en: { title: 'The first drip', summary: 'A shepherd hears water running, for the first time in anybody’s life. A new calendar is counted from this month.' },
    zh: { title: '第一滴水', summary: '一个牧羊人听见了水流声，在世的人谁也没听过。新历从这个月算起。' },
  },
  infant: {
    en: {
      title: 'The child in the ice',
      summary: 'Greta cuts a living infant out of the park at Askeford, and tells nobody where the child came from.',
      body: `There was a blanket with a royal laundry mark. [Greta](greta) burned it. She has never been sure why, except that the child was asleep and the world was about to be very interested.`,
    },
    zh: {
      title: '冰中的婴孩',
      summary: '格蕾塔从阿斯克渡的园林里锯出一个活着的婴儿，没有告诉任何人孩子的来历。',
      body: `孩子裹着一条毯子，上面有王宫洗衣房的记号。[格蕾塔](greta)把它烧了。她一直说不清为什么，只记得孩子睡着了，而全世界马上就要来打听。`,
    },
  },
  'wardens-founded': {
    en: { title: 'The Wardens are sworn in', summary: 'Eleven people, six saws, and a borrowed laundry.' },
    zh: { title: '融冰卫宣誓成立', summary: '十一个人，六把锯子，一间借来的洗衣房。' },
  },
  'right-signed': {
    en: { title: 'The Right of Return is signed', summary: 'A generous law, written by people who had not done the sum.' },
    zh: { title: '归还权签署', summary: '一部慷慨的法律，写它的人没有算过账。' },
  },
  fire: {
    en: {
      title: 'The Drying House fire',
      summary: 'Eleven dead. The inquiry blamed a stove.',
      body: `**What the inquiry found:** a cracked flue in the seventh room, and a door that stuck.

**What happened:** ten patients woke with the [red fever](fever), and by evening [Emil](emil) had the line along his jaw. He asked [Greta](greta) for three things: lamp oil, the key, and to tell people it was the stove.`,
    },
    zh: {
      title: '烘房大火',
      summary: '十一人死亡。调查认定是炉子的问题。',
      body: `**调查结论：**第七间的烟道开裂，门卡住了。

**实际经过：**十名病人醒来时带着[赤热病](fever)，到了傍晚，[埃米尔](emil)的下颌也出现了那道红线。他向[格蕾塔](greta)要了三样东西：灯油，钥匙，还有一句“是炉子出了故障”。`,
    },
  },
  waking: {
    en: { title: 'The king wakes', summary: 'Ona brings a young man round on the ninth day, asks his name, and writes it down before she understands it.' },
    zh: { title: '国王醒来', summary: '第九天，欧娜唤醒了一个年轻人，问了他的名字，写完才明白自己写下了什么。' },
  },
  jackdaw: {
    en: { title: 'The jackdaw talks', summary: 'Tuppence says three words that were not meant for anyone living.' },
    zh: { title: '寒鸦开口', summary: '两便士说出了一句话，本不是说给今人听的。' },
  },
  claim: {
    en: {
      title: 'The claim on Askeford',
      summary: 'In Casimir’s name, the Claimants ask the court for the whole city.',
      body: `[Dorrit](dorrit) filed for one mill. By the time the paper reached the magistrate it said *and all lands adjoining*, in a different ink. She thinks she knows whose.`,
    },
    zh: {
      title: '阿斯克渡归属案',
      summary: '归还派以卡西米尔的名义，向法庭要求归还整座城。',
      body: `[多丽特](dorrit)申请的只是一座磨坊。文书送到法官手上时，后面多了一句“及所有毗邻土地”，墨色不同。她觉得自己知道是谁写的。`,
    },
  },
  second: {
    en: {
      title: 'The second bargain',
      summary: 'Somebody goes back up to the roof. Not dated, because it has not been decided who.',
      body: `- If it is [Greta](greta), it is a confession.
- If it is [Casimir](casimir), it is an abdication.
- If it is [Ona](ona), the [Hush](hush) finally gets what it first asked for, and she gets to name the price.`,
    },
    zh: {
      title: '第二次交易',
      summary: '有人重新走上屋顶。没有日期，因为还没决定是谁。',
      body: `- 如果是[格蕾塔](greta)，那是忏悔。
- 如果是[卡西米尔](casimir)，那是退位。
- 如果是[欧娜](ona)，[寂主](hush)终于得到它最初想要的，而价钱由她来开。`,
    },
  },

  // Story

  'line-thaw': { en: { title: 'The thaw' }, zh: { title: '融冰' } },
  'line-summer': { en: { title: 'The last summer' }, zh: { title: '最后的夏天' } },
  'ch-name': { en: { title: 'A name in the book' }, zh: { title: '登记簿上的名字' } },
  'ch-stove': { en: { title: 'It was a stove' }, zh: { title: '是炉子出了故障' } },
  'ch-roof': { en: { title: 'Eleven minutes' }, zh: { title: '十一分钟' } },
  'sc-ninth': {
    en: {
      title: 'The ninth day',
      body: `On the ninth day you open the shutters and you talk. The heat has done its part by then. The ones who wake to silence sometimes think better of it.

So [Ona](ona) talked. She told the man on the bed about the price of lamp oil, and about [Pell](pell), who had walked [Old Patience](patience) through a farmer’s wall on Tuesday and apologised to the wall. She told him the year, because it is better to hear it with your eyes shut.

“It’s twenty-six,” she said. “Twenty-six since the thaw. Before that there were three hundred of the other kind.”

His hand moved. It went to his hip, where a sword would have been, found a blanket there, and lay down again.

“Is it still summer?” he said.

They all ask something. Most of them ask for a person. There was a list of answers pinned above the basin, in the old doctor’s handwriting, and this was not on it.

“Spring,” she said. “You’ve missed a bit. What’s your name?”

He told her. She wrote it in the book the way she wrote all of them, given name, family name, parish, and it was not until she went to blot the page that she read it.

Under the blanket, against his ribs, something small and furious began to move.

“That’s only [Tuppence](tuppence),” said the king. “Mind your fingers.”`,
    },
    zh: {
      title: '第九天',
      body: `到了第九天，要打开百叶窗，然后说话。热度该做的已经做完了。在寂静里醒来的人，有时会改主意。

于是[欧娜](ona)就说话。她对床上那个人说灯油又涨价了，说[佩尔](pell)星期二开着[老伙计](patience)撞穿了农夫家的墙，还向墙道了歉。她把年份也告诉了他，因为这种事最好闭着眼睛听。

“现在是二十六年，”她说，“融冰二十六年。在那之前，还有三百年是另一种。”

他的手动了。那只手伸向腰间本该挂剑的地方，摸到的是毯子，又落了回去。

“还是夏天吗？”他问。

他们都会问点什么，多数人问的是某个人。水盆上方钉着一张清单，是老医生的笔迹，写着该怎么回答。这一句不在上面。

“是春天，”她说，“你错过了一点。你叫什么名字？”

他说了。她像登记所有人那样写进簿子里：名，姓，教区。直到要吸干墨迹的时候，她才真正读到那几个字。

毯子底下，贴着他肋骨的地方，有个小东西气冲冲地动了起来。

“那只是[两便士](tuppence)，”国王说，“当心手指。”`,
    },
  },
  'sc-jackdaw': {
    en: {
      title: 'What the jackdaw said',
      body: `[Casimir](casimir) had been told to walk, so he walked, nine rooms out and nine rooms back, with the bird on his shoulder. In the fourth room he had to stop and hold on to the door.

“You’re doing well,” said [Ona](ona), who was mending a strap and not looking at him, which he was grateful for.

“Mind the step,” said [Tuppence](tuppence).

“There isn’t one.”

“There was at home,” he said. “She says it to everyone. She says it in the voice of the lady who kept her.” He got his breath. “She was the astronomer. She was the cleverest person I ever met, and that night she looked at me as if I were already a long way off.”

The jackdaw put her head on one side. She was looking at Ona.

“Take the rest,” she said.

It was not the voice for steps. It was very low, and quite steady, and it was the steadiness that made the hair rise on his arms. He had been on the stairs. He had heard that voice through a door, and had thought, for three hundred years or for a moment, that she was talking to a servant about the supper things.

Ona had put down the strap.

“The rest of what?” she said.`,
    },
    zh: {
      title: '寒鸦说的话',
      body: `他们叫[卡西米尔](casimir)多走路，他就走，九个房间过去，九个房间回来，肩上停着那只鸟。走到第四间，他不得不停下来扶住门。

“走得不错。”[欧娜](ona)说。她在补一根皮带，没有看他，这让他很感激。

“小心台阶。”[两便士](tuppence)说。

“这儿没有台阶。”

“从前家里有，”他说，“它对谁都这么说，学的是养它的那位女士的声音。”他喘匀了气，“她是天文官，是我见过最聪明的人。那天晚上她看着我，好像我已经离得很远了。”

寒鸦歪过头。它看着的是欧娜。

“其他的都拿去。”它说。

这不是说台阶的那个声音。它很低，也很稳，正是那份稳让他手臂上的汗毛竖了起来。当时他就在楼梯上，隔着门听见了这句话。三百年来，或者说那一瞬间，他一直以为她是在吩咐仆人收拾晚餐。

欧娜放下了皮带。

“其他的什么？”她问。`,
    },
  },
  'sc-papers': {
    en: {
      title: 'Forty witnesses',
      body: `[Dorrit Vane](dorrit) wants forty sets of papers by the end of the month, for forty people who are telling the truth. [Ilka](ilka) has never had an honest order that size.

To work out:

- What Ilka asks for instead of money.
- Dorrit sees a seven in a finished paper and remarks that the Wardens’ engine driver makes his just the same.
- It ends with Ilka alone, starting on the forty-first paper, which nobody ordered. It is for Pell.`,
    },
    zh: {
      title: '四十个证人',
      body: `[多丽特·韦恩](dorrit)月底前要四十套证件，给四十个说真话的人。[伊尔卡](ilka)从没接过这么大一笔老实生意。

待定：

- 伊尔卡不要钱，那她要什么？
- 多丽特看见一份做好的证件上的“7”，随口说融冰卫那个开步行机的也这么写。
- 结尾是伊尔卡独自一人，开始做第四十一份。没有人订过，那是给弟弟的。`,
    },
  },
  'sc-key': {
    en: {
      title: 'The key',
      body: `A flashback, and the only chapter opening from [Greta](greta)’s side.

[Emil](emil) talks to her through the door of the seventh room. He is cheerful. He goes through the list for the morning: who is due to be moved, who takes sugar. She holds the key the whole time and he never once asks whether she has used it.

Keep the fire itself off the page.`,
    },
    zh: {
      title: '钥匙',
      body: `闪回。全书只有这一章从[格蕾塔](greta)的视角开头。

[埃米尔](emil)隔着第七间的门和她说话，语气很轻快。他交代第二天早上的事：谁该换房间，谁喝茶要加糖。她一直攥着钥匙，而他自始至终没问她锁了没有。

不要正面写火。`,
    },
  },
  'sc-fever': {
    en: {
      title: 'Who knows the fever?',
      body: `A woman in the eighth room has a red line along her jaw, and [Ona](ona) needs someone who can tell her what it is. [Emil Rask](emil) would know.

*Canon warns about this scene, because Emil has been dead for seven years. That is the problem Ona has as well. Perhaps he left notes, and perhaps Greta kept them.*`,
    },
    zh: {
      title: '谁认得这种热病？',
      body: `第八间有个女人，下颌上有一道红线。[欧娜](ona)需要一个能告诉她这是什么的人。[埃米尔·拉斯克](emil)会知道。

*Canon 会对这一场发出提醒，因为埃米尔已经死了七年。欧娜面对的也正是这个难题。也许他留下了笔记，也许格蕾塔一直收着。*`,
    },
  },
  'sc-roof': {
    en: {
      title: 'Take the rest',
      body: `[Sabine](sabine) had brought a lamp up to the roof and then felt foolish and put it out. It was the last night of summer. The city below her was very quiet, as it had been for weeks, with the quiet of people listening to each other’s breathing.

She said what she had come to say. She had written it down beforehand and she said it in order, like a petition: the number of the dead, the number of the sick, what she was asking for. *Stop it*, she said. *You can. I have watched you do it to rivers.*

For a time there was nothing. Then the [Hush](hush) answered her in her own words, because they were the only ones to hand.

*Stop it,* it agreed. *What will you give?*

She had thought about that too. She offered her eyes, her work and her name. It was not interested in those. It had noticed that she was standing with her back to the stair, and it wished to know what was behind her, wrapped in a palace blanket and asleep.

There were eleven minutes left of the summer, and she used most of them.

“Not [the child](ona),” said Sabine at last. She was surprised by how level it came out. “Take the rest.”`,
    },
    zh: {
      title: '其他的都拿去',
      body: `[萨宾](sabine)提了一盏灯上屋顶，随后觉得可笑，又把它熄了。那是夏天的最后一夜。脚下的城市很静，几个星期以来一直这样静，是人们在听彼此呼吸的那种静。

她把要说的话说了。话是事先写好的，她按顺序说，像在念一份请愿书：死了多少人，病了多少人，她求的是什么。*停下它吧*，她说，*你做得到，我见过你让河停下来。*

有一阵子什么也没有。然后[寂主](hush)用她自己的话回答了她，因为手边只有这些。

*停下它，*它同意了，*你拿什么来换？*

这个她也想过。她拿眼睛换，拿毕生的工作换，拿名字换。它都不感兴趣。它注意到她一直背对楼梯站着，想知道她身后是什么，裹着王宫的毯子，正睡着。

夏天还剩十一分钟，她用掉了大半。

“[这孩子](ona)不行。”萨宾最后说。她没想到自己的声音会这么平稳。“其他的都拿去。”`,
    },
  },
}
