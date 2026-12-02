// Generated material contracts; no execution logic. Regenerate with tools/build-investigations.mjs.
export const CASES = [
  {
    "id": "01-permission",
    "title": "许可的重量",
    "subtitle": "THE WEIGHT OF PERMISSION",
    "brief": "这间房据称只会等待许可，再原样放走数据。库存检验都使用了容量为零的许可滴。它们的证词足够吗？",
    "discovery": "保持时间安排不变，改变许可滴的容量。找出一个能区分“被允许通过”和“被改变”的实验。",
    "repairGoal": "每滴 data 必须等到一滴 release；离开时容量保持不变。两个入口分别按 FIFO 配对。",
    "allowed": [
      "hold",
      "fuse",
      "track",
      "stamp"
    ],
    "editable": [
      {
        "x": 9,
        "y": 8
      }
    ],
    "focus": {
      "x": 9,
      "y": 8
    },
    "ordinary": [
      {
        "port": "data",
        "value": 7,
        "at": 0
      },
      {
        "port": "release",
        "value": 0,
        "at": 9
      }
    ],
    "witness": [
      {
        "port": "data",
        "value": 7,
        "at": 0
      },
      {
        "port": "release",
        "value": 5,
        "at": 9
      }
    ],
    "budget": 180,
    "ordinaryBudget": 180,
    "witnessBudget": 180,
    "comparison": {
      "timing": "sequence",
      "ports": [
        "out"
      ]
    },
    "timingFault": false,
    "hypotheses": [
      {
        "id": "weight",
        "text": "许可的容量参加了计算。"
      },
      {
        "id": "late",
        "text": "许可来得太晚，数据蒸发了。"
      },
      {
        "id": "zero",
        "text": "零容量等同于没有输入。"
      }
    ],
    "answer": "weight",
    "hint": "观察 out 的差额是否等于 release 的容量。两种会等待的房间，对第二滴的处理不同。",
    "explanation": "损坏的材料是 fuse：它等待两滴并相加。hold 同样等待两滴，但只保留后方数据。零许可掩盖了差异；零始终是一滴真实的信号。",
    "searchDomain": {
      "family": "one data / one release",
      "values": [
        0,
        1,
        2
      ],
      "releaseAt": [
        0,
        9
      ],
      "order": "data value, release value, release tick"
    },
    "file": "investigations/01-permission.faulty.json",
    "referenceFile": "investigations/01-permission.reference.json",
    "width": 25,
    "height": 12,
    "referenceMetrics": {
      "area": 27,
      "occupied": 27,
      "boundingArea": 147,
      "width": 21,
      "height": 7,
      "components": 4,
      "tracks": 23,
      "sources": 2,
      "sinks": 1,
      "cycles": 28
    }
  },
  {
    "id": "02-crossing",
    "title": "没有相遇的两滴",
    "subtitle": "TWO DROPS, NO MEETING",
    "brief": "两条运河在平面上相交。档案只记录过从西侧送来的信号；另一条路仍然没有证人。",
    "discovery": "让另一侧也送来一滴，包括容量为零的信号。分别观察两个出口，判断相交意味着什么。",
    "repairGoal": "west 的每滴只去 east，north 的每滴只去 south。两股流同时到达时仍各自直行，传播延迟均为 8 ticks。",
    "allowed": [
      "track",
      "cross"
    ],
    "editable": [
      {
        "x": 6,
        "y": 6
      }
    ],
    "focus": {
      "x": 6,
      "y": 6
    },
    "ordinary": [
      {
        "port": "west",
        "value": 7,
        "at": 0
      }
    ],
    "witness": [
      {
        "port": "west",
        "value": 7,
        "at": 0
      },
      {
        "port": "north",
        "value": 0,
        "at": 0
      }
    ],
    "budget": 96,
    "ordinaryBudget": 96,
    "witnessBudget": 96,
    "comparison": {
      "timing": "exact",
      "ports": [
        "east",
        "south"
      ]
    },
    "timingFault": false,
    "hypotheses": [
      {
        "id": "merge",
        "text": "交点把不同入口合成了一列。"
      },
      {
        "id": "sum",
        "text": "两滴在交点相加了。"
      },
      {
        "id": "north",
        "text": "北侧输入井拒绝了零。"
      }
    ],
    "answer": "merge",
    "hint": "给两个入口不同的数值，再看少掉的那滴是否出现在另一个出口。检查交点如何决定方向。",
    "explanation": "track 接收各侧信号并按到达先后送往同一个出口。cross 为每个入口保留独立直行通道。同一 tick 到达的两滴可以同时通过，互不配对。",
    "searchDomain": {
      "family": "one west drop, optional one north drop",
      "west": [
        0,
        1
      ],
      "north": [
        0,
        1
      ],
      "northAt": [
        0,
        1,
        9
      ],
      "order": "number of inputs, west value, north value, north tick"
    },
    "file": "investigations/02-crossing.faulty.json",
    "referenceFile": "investigations/02-crossing.reference.json",
    "width": 14,
    "height": 14,
    "referenceMetrics": {
      "area": 17,
      "occupied": 17,
      "boundingArea": 81,
      "width": 9,
      "height": 9,
      "components": 4,
      "tracks": 13,
      "sources": 2,
      "sinks": 2,
      "cycles": 8
    }
  },
  {
    "id": "03-overtake",
    "title": "后来者先到",
    "subtitle": "THE SECOND ARRIVES FIRST",
    "brief": "每次单独运送都正确。把两次发货靠近一点，档案里的次序却开始不可信。",
    "discovery": "保留两帧的数值与选择，缩短它们的注入间隔。查明数据被改写了，还是抵达次序发生了变化。",
    "repairGoal": "choice 为零走上路，其余值走下路；无论选择如何交替，out 按 data 的输入顺序原样输出。",
    "allowed": [
      "delay",
      "track",
      "hold",
      "stamp"
    ],
    "editable": [
      {
        "x": 19,
        "y": 10
      },
      {
        "x": 19,
        "y": 24
      }
    ],
    "focus": {
      "x": 27,
      "y": 17
    },
    "ordinary": [
      {
        "port": "data",
        "value": 7,
        "at": 0
      },
      {
        "port": "choice",
        "value": 1,
        "at": 0
      },
      {
        "port": "data",
        "value": 11,
        "at": 100
      },
      {
        "port": "choice",
        "value": 0,
        "at": 100
      }
    ],
    "witness": [
      {
        "port": "data",
        "value": 7,
        "at": 0
      },
      {
        "port": "choice",
        "value": 1,
        "at": 0
      },
      {
        "port": "data",
        "value": 11,
        "at": 1
      },
      {
        "port": "choice",
        "value": 0,
        "at": 1
      }
    ],
    "budget": 360,
    "ordinaryBudget": 360,
    "witnessBudget": 360,
    "comparison": {
      "timing": "sequence",
      "ports": [
        "out"
      ]
    },
    "timingFault": true,
    "hypotheses": [
      {
        "id": "overtake",
        "text": "两条路径的传播时间不同。"
      },
      {
        "id": "overwrite",
        "text": "后帧覆盖了前帧的数值。"
      },
      {
        "id": "choice",
        "text": "选择信号把容量变成了二进制。"
      }
    ],
    "answer": "overtake",
    "hint": "分别只送一帧，测量 choice=0 与 choice=1 的首次抵达时间。查看两个可维修的储时室。",
    "explanation": "gate 对两股入口按 FIFO 配对，数值没有被改写。两支路汇入同一 track 时按实际抵达顺序合流；短路上的后来者追上了长路上的先行者。匹配两条路径延迟可恢复流顺序。共同增加两侧延迟也是合法修复。",
    "searchDomain": {
      "family": "one or two frames, data_i=i, choices in {0,1}",
      "frames": [
        1,
        2
      ],
      "gaps": [
        0,
        1,
        2,
        3,
        4,
        5,
        6,
        7,
        8,
        9,
        10,
        11,
        12,
        13,
        14,
        15,
        16,
        17,
        18,
        19,
        20,
        21,
        22,
        23,
        24
      ],
      "order": "frame count, gap, choice bit pattern"
    },
    "file": "investigations/03-overtake.faulty.json",
    "referenceFile": "investigations/03-overtake.reference.json",
    "width": 44,
    "height": 27,
    "referenceMetrics": {
      "area": 100,
      "occupied": 100,
      "boundingArea": 920,
      "width": 40,
      "height": 23,
      "components": 6,
      "tracks": 94,
      "sources": 2,
      "sinks": 1,
      "cycles": 71
    }
  },
  {
    "id": "04-mux",
    "title": "选择之织，旧伤",
    "subtitle": "THE WEAVE REMEMBERS",
    "brief": "这是一代选择织机故障机制的重建。三路输入都能正确会合，单次选择也没有问题。它仍然可能背叛连续到来的帧。",
    "discovery": "把小机器中的时序判断带到大机器里。用两个相反的选择，让数据沿不同路径抵达同一个出口。",
    "repairGoal": "每帧按 select 选择 a 或 b；零选 a，非零选 b。三个入口各自保序，错峰和连续注入时仍保持完整帧的输出顺序。",
    "allowed": [
      "delay",
      "track",
      "hold",
      "stamp"
    ],
    "editable": [
      {
        "x": 56,
        "y": 20
      },
      {
        "x": 56,
        "y": 55
      }
    ],
    "focus": {
      "x": 56,
      "y": 36
    },
    "ordinary": [
      {
        "port": "a",
        "value": 7,
        "at": 0
      },
      {
        "port": "b",
        "value": 11,
        "at": 0
      },
      {
        "port": "select",
        "value": 1,
        "at": 0
      },
      {
        "port": "a",
        "value": 19,
        "at": 256
      },
      {
        "port": "b",
        "value": 23,
        "at": 256
      },
      {
        "port": "select",
        "value": 0,
        "at": 256
      }
    ],
    "witness": [
      {
        "port": "a",
        "value": 7,
        "at": 0
      },
      {
        "port": "b",
        "value": 11,
        "at": 0
      },
      {
        "port": "select",
        "value": 1,
        "at": 0
      },
      {
        "port": "a",
        "value": 19,
        "at": 1
      },
      {
        "port": "b",
        "value": 23,
        "at": 1
      },
      {
        "port": "select",
        "value": 0,
        "at": 1
      }
    ],
    "budget": 700,
    "ordinaryBudget": 700,
    "witnessBudget": 700,
    "comparison": {
      "timing": "sequence",
      "ports": [
        "out"
      ]
    },
    "timingFault": true,
    "hypotheses": [
      {
        "id": "paths",
        "text": "会合正确，但被选路径仍可能追越。"
      },
      {
        "id": "barrier",
        "text": "三个入口从来没有等待彼此。"
      },
      {
        "id": "carry",
        "text": "分支把数值当作进位拆开了。"
      }
    ],
    "answer": "paths",
    "hint": "先观察 ready 与 barrier，再测量两种选择到 out 的延迟。让较快一侧补足传播时间；不需要改变算术。",
    "explanation": "此变体保留了第一代的三路会合，只撤回了输出路径的延迟匹配。它重现“单帧正确，密集帧追越”的故障类别，未声称是历史原始源码的逐字复原。判定接受保持顺序的合法延迟组合。",
    "searchDomain": {
      "family": "one or two frames, a_i=2i, b_i=2i+1, selectors in {0,1}",
      "frames": [
        1,
        2
      ],
      "gaps": [
        0,
        1,
        2,
        3,
        4,
        5,
        6,
        7,
        8,
        9,
        10,
        11,
        12,
        13,
        14,
        15,
        16,
        17,
        18,
        19,
        20,
        21,
        22,
        23,
        24
      ],
      "order": "frame count, gap, selector bit pattern"
    },
    "file": "investigations/04-mux.faulty.json",
    "referenceFile": "investigations/04-mux.reference.json",
    "width": 84,
    "height": 58,
    "referenceMetrics": {
      "area": 388,
      "occupied": 388,
      "boundingArea": 4187,
      "width": 79,
      "height": 53,
      "components": 15,
      "tracks": 373,
      "sources": 3,
      "sinks": 3,
      "cycles": 204
    }
  },
  {
    "id": "05-returns",
    "title": "余相",
    "subtitle": "RESIDUAL PHASE",
    "brief": "两份最初的记录完全相同。一滴种子已经出发，之后没有人再发射信号。观察多长时间，才能相信它们拥有同一种节奏？",
    "discovery": "先检查初次抵达，再继续到第二次回返。将时间线拉远，观察一个周期的差异怎样累积成相位图案。",
    "repairGoal": "仅使用两滴初始种子。pulse0 从 T5 起每隔17拍抵达，pulse1 从 T5 起每隔19拍抵达；两路在 T5+323k 同时抵达。",
    "allowed": [
      "delay",
      "track",
      "hold",
      "stamp"
    ],
    "editable": [
      {
        "x": 5,
        "y": 8
      },
      {
        "x": 18,
        "y": 8
      }
    ],
    "focus": {
      "x": 11,
      "y": 7
    },
    "ordinary": [],
    "witness": [],
    "budget": 660,
    "ordinaryBudget": 6,
    "witnessBudget": 660,
    "comparison": {
      "timing": "exact",
      "ports": [
        "pulse0",
        "pulse1"
      ]
    },
    "timingFault": true,
    "hypotheses": [
      {
        "id": "period",
        "text": "起点相同，回返周期不同。"
      },
      {
        "id": "input",
        "text": "第二次抵达需要额外输入。"
      },
      {
        "id": "growth",
        "text": "每一圈都将容量加倍。"
      }
    ],
    "answer": "period",
    "hint": "首次抵达只经过开路，第二次才经过整个反馈环。测量相邻两个 pulse0 事件的间隔。",
    "explanation": "初始波前都在T5抵达，无法证明闭环相同。维修后两条真实反馈回路的周期为17与19，公共相位每323拍回到起点。相位视图中的每个刻点都应来自真实出口事件；图形不产生信号。",
    "searchDomain": {
      "family": "fixed two seeds, increasing observation horizon",
      "ticks": [
        6,
        80
      ],
      "order": "ascending exclusive simulation horizon"
    },
    "art": {
      "title": "余相 · Residual Phase",
      "periods": [
        17,
        19
      ],
      "jointPeriod": 323,
      "seedOnly": true,
      "longRunTicks": 10000,
      "ports": [
        "pulse0",
        "pulse1"
      ]
    },
    "file": "investigations/05-returns.faulty.json",
    "referenceFile": "investigations/05-returns.reference.json",
    "width": 31,
    "height": 14,
    "referenceMetrics": {
      "area": 22,
      "occupied": 22,
      "boundingArea": 57,
      "width": 19,
      "height": 3,
      "components": 8,
      "tracks": 14,
      "sources": 2,
      "sinks": 2,
      "cycles": 651
    }
  },
  {
    "id": "06-twin-sevens",
    "title": "同值之证",
    "subtitle": "THE WEIGHT OF LINEAGE",
    "brief": "两份记录都写着 7、7，甚至抵达拍也相同。沿着每次抵达回看，确认是哪一次注入走到了出口。",
    "discovery": "在对照规则中开启来源，再点击首次分歧，分别追踪两边的第一滴。保持两滴的容量都为 7。",
    "repairGoal": "出口按 data 的注入顺序保留每一滴及配对的 choice 来源。只调整两个储时室，使疏密不同的输入都保持次序。",
    "allowed": [
      "delay"
    ],
    "editable": [
      {
        "x": 8,
        "y": 5
      },
      {
        "x": 8,
        "y": 8
      }
    ],
    "focus": {
      "x": 9,
      "y": 6
    },
    "ordinary": [
      {
        "port": "data",
        "value": 7,
        "at": 0
      },
      {
        "port": "choice",
        "value": 1,
        "at": 0
      },
      {
        "port": "data",
        "value": 7,
        "at": 1
      },
      {
        "port": "choice",
        "value": 0,
        "at": 1
      }
    ],
    "witness": [
      {
        "port": "data",
        "value": 7,
        "at": 0
      },
      {
        "port": "choice",
        "value": 1,
        "at": 0
      },
      {
        "port": "data",
        "value": 7,
        "at": 1
      },
      {
        "port": "choice",
        "value": 0,
        "at": 1
      }
    ],
    "budget": 64,
    "ordinaryBudget": 64,
    "witnessBudget": 64,
    "initialComparison": {
      "matchValue": true,
      "matchTick": false,
      "matchLineage": false,
      "ports": [
        "out"
      ]
    },
    "comparison": {
      "matchValue": true,
      "matchTick": false,
      "matchLineage": true,
      "ports": [
        "out"
      ]
    },
    "timingFault": true,
    "hypotheses": [
      {
        "id": "lineage",
        "text": "短路上的第二滴先进入合流轨。"
      },
      {
        "id": "charge",
        "text": "其中一滴的容量被改写。"
      },
      {
        "id": "loss",
        "text": "第一滴消失，第二滴被复制。"
      }
    ],
    "answer": "lineage",
    "hint": "分别只送一帧，测量 choice 为 0 和 1 时的出口拍。匹配总路程所需的拍数。",
    "explanation": "两条支路各自保留容量，但后来出发的 7 提早到达合流轨。它带着第二次 data 和第二次 choice 的来源。两边的出口记录逐项相同；追踪来源才会显出交换。共同增加两边的传播延时仍能保序。",
    "searchDomain": {
      "family": "one or two 7-charge frames, choices in {0,1}",
      "gaps": [
        0,
        1,
        2,
        4,
        8
      ],
      "order": "frame count, gap, choice bit pattern"
    },
    "file": "investigations/06-twin-sevens.faulty.json",
    "referenceFile": "investigations/06-twin-sevens.reference.json",
    "width": 18,
    "height": 12,
    "referenceMetrics": {
      "area": 29,
      "occupied": 29,
      "boundingArea": 98,
      "width": 14,
      "height": 7,
      "components": 6,
      "tracks": 23,
      "sources": 2,
      "sinks": 1,
      "cycles": 23
    }
  }
];
export const CONTRACTS = {
  "01-permission": {
    "width": 25,
    "height": 12,
    "seeds": [],
    "fixedCells": [
      {
        "x": 9,
        "y": 2,
        "type": "source",
        "dir": 1,
        "label": "release"
      },
      {
        "x": 9,
        "y": 3,
        "type": "track",
        "dir": 1
      },
      {
        "x": 9,
        "y": 4,
        "type": "track",
        "dir": 1
      },
      {
        "x": 9,
        "y": 5,
        "type": "track",
        "dir": 1
      },
      {
        "x": 9,
        "y": 6,
        "type": "track",
        "dir": 1
      },
      {
        "x": 9,
        "y": 7,
        "type": "track",
        "dir": 1
      },
      {
        "x": 2,
        "y": 8,
        "type": "source",
        "dir": 0,
        "label": "data"
      },
      {
        "x": 3,
        "y": 8,
        "type": "track",
        "dir": 0
      },
      {
        "x": 4,
        "y": 8,
        "type": "track",
        "dir": 0
      },
      {
        "x": 5,
        "y": 8,
        "type": "track",
        "dir": 0
      },
      {
        "x": 6,
        "y": 8,
        "type": "track",
        "dir": 0
      },
      {
        "x": 7,
        "y": 8,
        "type": "track",
        "dir": 0
      },
      {
        "x": 8,
        "y": 8,
        "type": "track",
        "dir": 0
      },
      {
        "x": 10,
        "y": 8,
        "type": "track",
        "dir": 0
      },
      {
        "x": 11,
        "y": 8,
        "type": "track",
        "dir": 0
      },
      {
        "x": 12,
        "y": 8,
        "type": "track",
        "dir": 0
      },
      {
        "x": 13,
        "y": 8,
        "type": "track",
        "dir": 0
      },
      {
        "x": 14,
        "y": 8,
        "type": "track",
        "dir": 0
      },
      {
        "x": 15,
        "y": 8,
        "type": "track",
        "dir": 0
      },
      {
        "x": 16,
        "y": 8,
        "type": "track",
        "dir": 0
      },
      {
        "x": 17,
        "y": 8,
        "type": "track",
        "dir": 0
      },
      {
        "x": 18,
        "y": 8,
        "type": "track",
        "dir": 0
      },
      {
        "x": 19,
        "y": 8,
        "type": "track",
        "dir": 0
      },
      {
        "x": 20,
        "y": 8,
        "type": "track",
        "dir": 0
      },
      {
        "x": 21,
        "y": 8,
        "type": "track",
        "dir": 0
      },
      {
        "x": 22,
        "y": 8,
        "type": "sink",
        "dir": 0,
        "label": "out"
      }
    ]
  },
  "02-crossing": {
    "width": 14,
    "height": 14,
    "seeds": [],
    "fixedCells": [
      {
        "x": 6,
        "y": 2,
        "type": "source",
        "dir": 1,
        "label": "north"
      },
      {
        "x": 6,
        "y": 3,
        "type": "track",
        "dir": 1
      },
      {
        "x": 6,
        "y": 4,
        "type": "track",
        "dir": 1
      },
      {
        "x": 6,
        "y": 5,
        "type": "track",
        "dir": 1
      },
      {
        "x": 2,
        "y": 6,
        "type": "source",
        "dir": 0,
        "label": "west"
      },
      {
        "x": 3,
        "y": 6,
        "type": "track",
        "dir": 0
      },
      {
        "x": 4,
        "y": 6,
        "type": "track",
        "dir": 0
      },
      {
        "x": 5,
        "y": 6,
        "type": "track",
        "dir": 0
      },
      {
        "x": 7,
        "y": 6,
        "type": "track",
        "dir": 0
      },
      {
        "x": 8,
        "y": 6,
        "type": "track",
        "dir": 0
      },
      {
        "x": 9,
        "y": 6,
        "type": "track",
        "dir": 0
      },
      {
        "x": 10,
        "y": 6,
        "type": "sink",
        "dir": 0,
        "label": "east"
      },
      {
        "x": 6,
        "y": 7,
        "type": "track",
        "dir": 1
      },
      {
        "x": 6,
        "y": 8,
        "type": "track",
        "dir": 1
      },
      {
        "x": 6,
        "y": 9,
        "type": "track",
        "dir": 1
      },
      {
        "x": 6,
        "y": 10,
        "type": "sink",
        "dir": 1,
        "label": "south"
      }
    ]
  },
  "03-overtake": {
    "width": 44,
    "height": 27,
    "seeds": [],
    "fixedCells": [
      {
        "x": 10,
        "y": 2,
        "type": "source",
        "dir": 1,
        "label": "choice"
      },
      {
        "x": 10,
        "y": 3,
        "type": "track",
        "dir": 1
      },
      {
        "x": 10,
        "y": 4,
        "type": "track",
        "dir": 1
      },
      {
        "x": 10,
        "y": 5,
        "type": "track",
        "dir": 1
      },
      {
        "x": 10,
        "y": 6,
        "type": "track",
        "dir": 1
      },
      {
        "x": 10,
        "y": 7,
        "type": "track",
        "dir": 1
      },
      {
        "x": 10,
        "y": 8,
        "type": "track",
        "dir": 1
      },
      {
        "x": 10,
        "y": 9,
        "type": "track",
        "dir": 1
      },
      {
        "x": 32,
        "y": 9,
        "type": "track",
        "dir": 0
      },
      {
        "x": 33,
        "y": 9,
        "type": "track",
        "dir": 0
      },
      {
        "x": 34,
        "y": 9,
        "type": "track",
        "dir": 1
      },
      {
        "x": 2,
        "y": 10,
        "type": "source",
        "dir": 0,
        "label": "data"
      },
      {
        "x": 3,
        "y": 10,
        "type": "track",
        "dir": 0
      },
      {
        "x": 4,
        "y": 10,
        "type": "track",
        "dir": 0
      },
      {
        "x": 5,
        "y": 10,
        "type": "track",
        "dir": 0
      },
      {
        "x": 6,
        "y": 10,
        "type": "track",
        "dir": 0
      },
      {
        "x": 7,
        "y": 10,
        "type": "track",
        "dir": 0
      },
      {
        "x": 8,
        "y": 10,
        "type": "track",
        "dir": 0
      },
      {
        "x": 9,
        "y": 10,
        "type": "track",
        "dir": 0
      },
      {
        "x": 10,
        "y": 10,
        "type": "gate",
        "dir": 0
      },
      {
        "x": 11,
        "y": 10,
        "type": "track",
        "dir": 0
      },
      {
        "x": 12,
        "y": 10,
        "type": "track",
        "dir": 0
      },
      {
        "x": 13,
        "y": 10,
        "type": "track",
        "dir": 0
      },
      {
        "x": 14,
        "y": 10,
        "type": "track",
        "dir": 0
      },
      {
        "x": 15,
        "y": 10,
        "type": "track",
        "dir": 0
      },
      {
        "x": 16,
        "y": 10,
        "type": "track",
        "dir": 0
      },
      {
        "x": 17,
        "y": 10,
        "type": "track",
        "dir": 0
      },
      {
        "x": 18,
        "y": 10,
        "type": "track",
        "dir": 0
      },
      {
        "x": 20,
        "y": 10,
        "type": "track",
        "dir": 0
      },
      {
        "x": 21,
        "y": 10,
        "type": "track",
        "dir": 0
      },
      {
        "x": 22,
        "y": 10,
        "type": "track",
        "dir": 0
      },
      {
        "x": 23,
        "y": 10,
        "type": "track",
        "dir": 0
      },
      {
        "x": 24,
        "y": 10,
        "type": "track",
        "dir": 0
      },
      {
        "x": 25,
        "y": 10,
        "type": "track",
        "dir": 0
      },
      {
        "x": 26,
        "y": 10,
        "type": "track",
        "dir": 0
      },
      {
        "x": 27,
        "y": 10,
        "type": "track",
        "dir": 0
      },
      {
        "x": 28,
        "y": 10,
        "type": "track",
        "dir": 0
      },
      {
        "x": 29,
        "y": 10,
        "type": "track",
        "dir": 0
      },
      {
        "x": 30,
        "y": 10,
        "type": "track",
        "dir": 0
      },
      {
        "x": 31,
        "y": 10,
        "type": "track",
        "dir": 0
      },
      {
        "x": 32,
        "y": 10,
        "type": "cross",
        "dir": 0
      },
      {
        "x": 33,
        "y": 10,
        "type": "track",
        "dir": 0
      },
      {
        "x": 34,
        "y": 10,
        "type": "track",
        "dir": 0
      },
      {
        "x": 35,
        "y": 10,
        "type": "track",
        "dir": 0
      },
      {
        "x": 36,
        "y": 10,
        "type": "track",
        "dir": 0
      },
      {
        "x": 37,
        "y": 10,
        "type": "track",
        "dir": 0
      },
      {
        "x": 38,
        "y": 10,
        "type": "track",
        "dir": 0
      },
      {
        "x": 39,
        "y": 10,
        "type": "track",
        "dir": 0
      },
      {
        "x": 40,
        "y": 10,
        "type": "track",
        "dir": 0
      },
      {
        "x": 41,
        "y": 10,
        "type": "sink",
        "dir": 0,
        "label": "out"
      },
      {
        "x": 10,
        "y": 11,
        "type": "track",
        "dir": 1
      },
      {
        "x": 32,
        "y": 11,
        "type": "track",
        "dir": 3
      },
      {
        "x": 10,
        "y": 12,
        "type": "track",
        "dir": 1
      },
      {
        "x": 32,
        "y": 12,
        "type": "track",
        "dir": 3
      },
      {
        "x": 10,
        "y": 13,
        "type": "track",
        "dir": 1
      },
      {
        "x": 32,
        "y": 13,
        "type": "track",
        "dir": 3
      },
      {
        "x": 10,
        "y": 14,
        "type": "track",
        "dir": 1
      },
      {
        "x": 32,
        "y": 14,
        "type": "track",
        "dir": 3
      },
      {
        "x": 10,
        "y": 15,
        "type": "track",
        "dir": 1
      },
      {
        "x": 32,
        "y": 15,
        "type": "track",
        "dir": 3
      },
      {
        "x": 10,
        "y": 16,
        "type": "track",
        "dir": 1
      },
      {
        "x": 32,
        "y": 16,
        "type": "track",
        "dir": 3
      },
      {
        "x": 10,
        "y": 17,
        "type": "track",
        "dir": 1
      },
      {
        "x": 32,
        "y": 17,
        "type": "track",
        "dir": 3
      },
      {
        "x": 10,
        "y": 18,
        "type": "track",
        "dir": 1
      },
      {
        "x": 32,
        "y": 18,
        "type": "track",
        "dir": 3
      },
      {
        "x": 10,
        "y": 19,
        "type": "track",
        "dir": 1
      },
      {
        "x": 32,
        "y": 19,
        "type": "track",
        "dir": 3
      },
      {
        "x": 10,
        "y": 20,
        "type": "track",
        "dir": 1
      },
      {
        "x": 32,
        "y": 20,
        "type": "track",
        "dir": 3
      },
      {
        "x": 10,
        "y": 21,
        "type": "track",
        "dir": 1
      },
      {
        "x": 32,
        "y": 21,
        "type": "track",
        "dir": 3
      },
      {
        "x": 10,
        "y": 22,
        "type": "track",
        "dir": 1
      },
      {
        "x": 32,
        "y": 22,
        "type": "track",
        "dir": 3
      },
      {
        "x": 10,
        "y": 23,
        "type": "track",
        "dir": 1
      },
      {
        "x": 32,
        "y": 23,
        "type": "track",
        "dir": 3
      },
      {
        "x": 10,
        "y": 24,
        "type": "track",
        "dir": 0
      },
      {
        "x": 11,
        "y": 24,
        "type": "track",
        "dir": 0
      },
      {
        "x": 12,
        "y": 24,
        "type": "track",
        "dir": 0
      },
      {
        "x": 13,
        "y": 24,
        "type": "track",
        "dir": 0
      },
      {
        "x": 14,
        "y": 24,
        "type": "track",
        "dir": 0
      },
      {
        "x": 15,
        "y": 24,
        "type": "track",
        "dir": 0
      },
      {
        "x": 16,
        "y": 24,
        "type": "track",
        "dir": 0
      },
      {
        "x": 17,
        "y": 24,
        "type": "track",
        "dir": 0
      },
      {
        "x": 18,
        "y": 24,
        "type": "track",
        "dir": 0
      },
      {
        "x": 20,
        "y": 24,
        "type": "track",
        "dir": 0
      },
      {
        "x": 21,
        "y": 24,
        "type": "track",
        "dir": 0
      },
      {
        "x": 22,
        "y": 24,
        "type": "track",
        "dir": 0
      },
      {
        "x": 23,
        "y": 24,
        "type": "track",
        "dir": 0
      },
      {
        "x": 24,
        "y": 24,
        "type": "track",
        "dir": 0
      },
      {
        "x": 25,
        "y": 24,
        "type": "track",
        "dir": 0
      },
      {
        "x": 26,
        "y": 24,
        "type": "track",
        "dir": 0
      },
      {
        "x": 27,
        "y": 24,
        "type": "track",
        "dir": 0
      },
      {
        "x": 28,
        "y": 24,
        "type": "track",
        "dir": 0
      },
      {
        "x": 29,
        "y": 24,
        "type": "track",
        "dir": 0
      },
      {
        "x": 30,
        "y": 24,
        "type": "track",
        "dir": 0
      },
      {
        "x": 31,
        "y": 24,
        "type": "track",
        "dir": 0
      },
      {
        "x": 32,
        "y": 24,
        "type": "track",
        "dir": 3
      }
    ]
  },
  "04-mux": {
    "width": 84,
    "height": 58,
    "seeds": [],
    "fixedCells": [
      {
        "x": 19,
        "y": 3,
        "type": "source",
        "dir": 0,
        "label": "select"
      },
      {
        "x": 20,
        "y": 3,
        "type": "track",
        "dir": 0
      },
      {
        "x": 21,
        "y": 3,
        "type": "track",
        "dir": 0
      },
      {
        "x": 22,
        "y": 3,
        "type": "track",
        "dir": 0
      },
      {
        "x": 23,
        "y": 3,
        "type": "track",
        "dir": 0
      },
      {
        "x": 24,
        "y": 3,
        "type": "track",
        "dir": 0
      },
      {
        "x": 25,
        "y": 3,
        "type": "track",
        "dir": 0
      },
      {
        "x": 26,
        "y": 3,
        "type": "track",
        "dir": 0
      },
      {
        "x": 27,
        "y": 3,
        "type": "track",
        "dir": 0
      },
      {
        "x": 28,
        "y": 3,
        "type": "track",
        "dir": 0
      },
      {
        "x": 29,
        "y": 3,
        "type": "track",
        "dir": 1
      },
      {
        "x": 29,
        "y": 4,
        "type": "track",
        "dir": 1
      },
      {
        "x": 29,
        "y": 5,
        "type": "track",
        "dir": 1
      },
      {
        "x": 29,
        "y": 6,
        "type": "track",
        "dir": 1
      },
      {
        "x": 29,
        "y": 7,
        "type": "track",
        "dir": 1
      },
      {
        "x": 28,
        "y": 8,
        "type": "track",
        "dir": 0
      },
      {
        "x": 29,
        "y": 8,
        "type": "cross",
        "dir": 0
      },
      {
        "x": 30,
        "y": 8,
        "type": "track",
        "dir": 1
      },
      {
        "x": 28,
        "y": 9,
        "type": "track",
        "dir": 3
      },
      {
        "x": 29,
        "y": 9,
        "type": "track",
        "dir": 0
      },
      {
        "x": 30,
        "y": 9,
        "type": "hold",
        "dir": 0
      },
      {
        "x": 31,
        "y": 9,
        "type": "track",
        "dir": 0
      },
      {
        "x": 32,
        "y": 9,
        "type": "track",
        "dir": 0
      },
      {
        "x": 33,
        "y": 9,
        "type": "track",
        "dir": 0
      },
      {
        "x": 34,
        "y": 9,
        "type": "track",
        "dir": 0
      },
      {
        "x": 35,
        "y": 9,
        "type": "track",
        "dir": 0
      },
      {
        "x": 36,
        "y": 9,
        "type": "track",
        "dir": 0
      },
      {
        "x": 37,
        "y": 9,
        "type": "track",
        "dir": 0
      },
      {
        "x": 38,
        "y": 9,
        "type": "track",
        "dir": 0
      },
      {
        "x": 39,
        "y": 9,
        "type": "track",
        "dir": 0
      },
      {
        "x": 40,
        "y": 9,
        "type": "echo",
        "dir": 0
      },
      {
        "x": 41,
        "y": 9,
        "type": "track",
        "dir": 0
      },
      {
        "x": 42,
        "y": 9,
        "type": "track",
        "dir": 1
      },
      {
        "x": 28,
        "y": 10,
        "type": "track",
        "dir": 3
      },
      {
        "x": 40,
        "y": 10,
        "type": "track",
        "dir": 1
      },
      {
        "x": 42,
        "y": 10,
        "type": "track",
        "dir": 1
      },
      {
        "x": 28,
        "y": 11,
        "type": "track",
        "dir": 3
      },
      {
        "x": 40,
        "y": 11,
        "type": "track",
        "dir": 1
      },
      {
        "x": 42,
        "y": 11,
        "type": "track",
        "dir": 1
      },
      {
        "x": 28,
        "y": 12,
        "type": "track",
        "dir": 3
      },
      {
        "x": 40,
        "y": 12,
        "type": "track",
        "dir": 1
      },
      {
        "x": 42,
        "y": 12,
        "type": "track",
        "dir": 1
      },
      {
        "x": 28,
        "y": 13,
        "type": "track",
        "dir": 3
      },
      {
        "x": 40,
        "y": 13,
        "type": "track",
        "dir": 1
      },
      {
        "x": 42,
        "y": 13,
        "type": "track",
        "dir": 1
      },
      {
        "x": 28,
        "y": 14,
        "type": "track",
        "dir": 3
      },
      {
        "x": 40,
        "y": 14,
        "type": "track",
        "dir": 1
      },
      {
        "x": 42,
        "y": 14,
        "type": "track",
        "dir": 1
      },
      {
        "x": 28,
        "y": 15,
        "type": "track",
        "dir": 3
      },
      {
        "x": 40,
        "y": 15,
        "type": "track",
        "dir": 1
      },
      {
        "x": 42,
        "y": 15,
        "type": "track",
        "dir": 1
      },
      {
        "x": 28,
        "y": 16,
        "type": "track",
        "dir": 3
      },
      {
        "x": 40,
        "y": 16,
        "type": "track",
        "dir": 1
      },
      {
        "x": 42,
        "y": 16,
        "type": "track",
        "dir": 1
      },
      {
        "x": 28,
        "y": 17,
        "type": "track",
        "dir": 3
      },
      {
        "x": 40,
        "y": 17,
        "type": "track",
        "dir": 1
      },
      {
        "x": 42,
        "y": 17,
        "type": "track",
        "dir": 1
      },
      {
        "x": 28,
        "y": 18,
        "type": "track",
        "dir": 3
      },
      {
        "x": 40,
        "y": 18,
        "type": "track",
        "dir": 1
      },
      {
        "x": 42,
        "y": 18,
        "type": "track",
        "dir": 1
      },
      {
        "x": 28,
        "y": 19,
        "type": "track",
        "dir": 3
      },
      {
        "x": 40,
        "y": 19,
        "type": "track",
        "dir": 1
      },
      {
        "x": 42,
        "y": 19,
        "type": "track",
        "dir": 1
      },
      {
        "x": 69,
        "y": 19,
        "type": "track",
        "dir": 0
      },
      {
        "x": 70,
        "y": 19,
        "type": "track",
        "dir": 0
      },
      {
        "x": 71,
        "y": 19,
        "type": "track",
        "dir": 1
      },
      {
        "x": 3,
        "y": 20,
        "type": "source",
        "dir": 0,
        "label": "a"
      },
      {
        "x": 4,
        "y": 20,
        "type": "track",
        "dir": 0
      },
      {
        "x": 5,
        "y": 20,
        "type": "track",
        "dir": 0
      },
      {
        "x": 6,
        "y": 20,
        "type": "track",
        "dir": 0
      },
      {
        "x": 7,
        "y": 20,
        "type": "track",
        "dir": 0
      },
      {
        "x": 8,
        "y": 20,
        "type": "track",
        "dir": 0
      },
      {
        "x": 9,
        "y": 20,
        "type": "track",
        "dir": 0
      },
      {
        "x": 10,
        "y": 20,
        "type": "echo",
        "dir": 0
      },
      {
        "x": 11,
        "y": 20,
        "type": "track",
        "dir": 0
      },
      {
        "x": 12,
        "y": 20,
        "type": "track",
        "dir": 0
      },
      {
        "x": 13,
        "y": 20,
        "type": "track",
        "dir": 0
      },
      {
        "x": 14,
        "y": 20,
        "type": "track",
        "dir": 0
      },
      {
        "x": 15,
        "y": 20,
        "type": "track",
        "dir": 0
      },
      {
        "x": 16,
        "y": 20,
        "type": "track",
        "dir": 0
      },
      {
        "x": 17,
        "y": 20,
        "type": "track",
        "dir": 0
      },
      {
        "x": 18,
        "y": 20,
        "type": "track",
        "dir": 0
      },
      {
        "x": 19,
        "y": 20,
        "type": "track",
        "dir": 0
      },
      {
        "x": 20,
        "y": 20,
        "type": "track",
        "dir": 0
      },
      {
        "x": 21,
        "y": 20,
        "type": "track",
        "dir": 0
      },
      {
        "x": 22,
        "y": 20,
        "type": "track",
        "dir": 0
      },
      {
        "x": 23,
        "y": 20,
        "type": "track",
        "dir": 0
      },
      {
        "x": 24,
        "y": 20,
        "type": "track",
        "dir": 0
      },
      {
        "x": 25,
        "y": 20,
        "type": "track",
        "dir": 0
      },
      {
        "x": 26,
        "y": 20,
        "type": "track",
        "dir": 0
      },
      {
        "x": 27,
        "y": 20,
        "type": "track",
        "dir": 0
      },
      {
        "x": 28,
        "y": 20,
        "type": "cross",
        "dir": 0
      },
      {
        "x": 29,
        "y": 20,
        "type": "track",
        "dir": 0
      },
      {
        "x": 30,
        "y": 20,
        "type": "track",
        "dir": 0
      },
      {
        "x": 31,
        "y": 20,
        "type": "track",
        "dir": 0
      },
      {
        "x": 32,
        "y": 20,
        "type": "track",
        "dir": 0
      },
      {
        "x": 33,
        "y": 20,
        "type": "track",
        "dir": 0
      },
      {
        "x": 34,
        "y": 20,
        "type": "track",
        "dir": 0
      },
      {
        "x": 35,
        "y": 20,
        "type": "track",
        "dir": 0
      },
      {
        "x": 36,
        "y": 20,
        "type": "track",
        "dir": 0
      },
      {
        "x": 37,
        "y": 20,
        "type": "track",
        "dir": 0
      },
      {
        "x": 38,
        "y": 20,
        "type": "track",
        "dir": 0
      },
      {
        "x": 39,
        "y": 20,
        "type": "track",
        "dir": 0
      },
      {
        "x": 40,
        "y": 20,
        "type": "cross",
        "dir": 0
      },
      {
        "x": 41,
        "y": 20,
        "type": "track",
        "dir": 0
      },
      {
        "x": 42,
        "y": 20,
        "type": "gate",
        "dir": 0
      },
      {
        "x": 43,
        "y": 20,
        "type": "track",
        "dir": 0
      },
      {
        "x": 44,
        "y": 20,
        "type": "track",
        "dir": 0
      },
      {
        "x": 45,
        "y": 20,
        "type": "track",
        "dir": 0
      },
      {
        "x": 46,
        "y": 20,
        "type": "track",
        "dir": 0
      },
      {
        "x": 47,
        "y": 20,
        "type": "track",
        "dir": 0
      },
      {
        "x": 48,
        "y": 20,
        "type": "track",
        "dir": 0
      },
      {
        "x": 49,
        "y": 20,
        "type": "track",
        "dir": 0
      },
      {
        "x": 50,
        "y": 20,
        "type": "track",
        "dir": 0
      },
      {
        "x": 51,
        "y": 20,
        "type": "track",
        "dir": 0
      },
      {
        "x": 52,
        "y": 20,
        "type": "track",
        "dir": 0
      },
      {
        "x": 53,
        "y": 20,
        "type": "track",
        "dir": 0
      },
      {
        "x": 54,
        "y": 20,
        "type": "track",
        "dir": 0
      },
      {
        "x": 55,
        "y": 20,
        "type": "track",
        "dir": 0
      },
      {
        "x": 57,
        "y": 20,
        "type": "track",
        "dir": 0
      },
      {
        "x": 58,
        "y": 20,
        "type": "track",
        "dir": 0
      },
      {
        "x": 59,
        "y": 20,
        "type": "track",
        "dir": 0
      },
      {
        "x": 60,
        "y": 20,
        "type": "track",
        "dir": 0
      },
      {
        "x": 61,
        "y": 20,
        "type": "track",
        "dir": 0
      },
      {
        "x": 62,
        "y": 20,
        "type": "track",
        "dir": 0
      },
      {
        "x": 63,
        "y": 20,
        "type": "track",
        "dir": 0
      },
      {
        "x": 64,
        "y": 20,
        "type": "track",
        "dir": 0
      },
      {
        "x": 65,
        "y": 20,
        "type": "track",
        "dir": 0
      },
      {
        "x": 66,
        "y": 20,
        "type": "track",
        "dir": 0
      },
      {
        "x": 67,
        "y": 20,
        "type": "track",
        "dir": 0
      },
      {
        "x": 68,
        "y": 20,
        "type": "track",
        "dir": 0
      },
      {
        "x": 69,
        "y": 20,
        "type": "cross",
        "dir": 0
      },
      {
        "x": 70,
        "y": 20,
        "type": "track",
        "dir": 0
      },
      {
        "x": 71,
        "y": 20,
        "type": "track",
        "dir": 0
      },
      {
        "x": 72,
        "y": 20,
        "type": "track",
        "dir": 0
      },
      {
        "x": 73,
        "y": 20,
        "type": "track",
        "dir": 0
      },
      {
        "x": 74,
        "y": 20,
        "type": "track",
        "dir": 0
      },
      {
        "x": 75,
        "y": 20,
        "type": "track",
        "dir": 0
      },
      {
        "x": 76,
        "y": 20,
        "type": "track",
        "dir": 0
      },
      {
        "x": 77,
        "y": 20,
        "type": "track",
        "dir": 0
      },
      {
        "x": 78,
        "y": 20,
        "type": "track",
        "dir": 0
      },
      {
        "x": 79,
        "y": 20,
        "type": "track",
        "dir": 0
      },
      {
        "x": 80,
        "y": 20,
        "type": "track",
        "dir": 0
      },
      {
        "x": 81,
        "y": 20,
        "type": "sink",
        "dir": 0,
        "label": "out"
      },
      {
        "x": 10,
        "y": 21,
        "type": "track",
        "dir": 1
      },
      {
        "x": 28,
        "y": 21,
        "type": "track",
        "dir": 3
      },
      {
        "x": 40,
        "y": 21,
        "type": "track",
        "dir": 1
      },
      {
        "x": 42,
        "y": 21,
        "type": "track",
        "dir": 1
      },
      {
        "x": 69,
        "y": 21,
        "type": "track",
        "dir": 3
      },
      {
        "x": 10,
        "y": 22,
        "type": "track",
        "dir": 1
      },
      {
        "x": 28,
        "y": 22,
        "type": "track",
        "dir": 3
      },
      {
        "x": 40,
        "y": 22,
        "type": "track",
        "dir": 1
      },
      {
        "x": 42,
        "y": 22,
        "type": "track",
        "dir": 1
      },
      {
        "x": 69,
        "y": 22,
        "type": "track",
        "dir": 3
      },
      {
        "x": 10,
        "y": 23,
        "type": "track",
        "dir": 1
      },
      {
        "x": 28,
        "y": 23,
        "type": "track",
        "dir": 3
      },
      {
        "x": 40,
        "y": 23,
        "type": "track",
        "dir": 1
      },
      {
        "x": 42,
        "y": 23,
        "type": "track",
        "dir": 1
      },
      {
        "x": 69,
        "y": 23,
        "type": "track",
        "dir": 3
      },
      {
        "x": 10,
        "y": 24,
        "type": "track",
        "dir": 1
      },
      {
        "x": 28,
        "y": 24,
        "type": "track",
        "dir": 3
      },
      {
        "x": 40,
        "y": 24,
        "type": "track",
        "dir": 1
      },
      {
        "x": 42,
        "y": 24,
        "type": "track",
        "dir": 1
      },
      {
        "x": 69,
        "y": 24,
        "type": "track",
        "dir": 3
      },
      {
        "x": 10,
        "y": 25,
        "type": "track",
        "dir": 1
      },
      {
        "x": 28,
        "y": 25,
        "type": "track",
        "dir": 3
      },
      {
        "x": 40,
        "y": 25,
        "type": "track",
        "dir": 1
      },
      {
        "x": 42,
        "y": 25,
        "type": "track",
        "dir": 1
      },
      {
        "x": 69,
        "y": 25,
        "type": "track",
        "dir": 3
      },
      {
        "x": 10,
        "y": 26,
        "type": "track",
        "dir": 1
      },
      {
        "x": 28,
        "y": 26,
        "type": "track",
        "dir": 3
      },
      {
        "x": 40,
        "y": 26,
        "type": "track",
        "dir": 1
      },
      {
        "x": 42,
        "y": 26,
        "type": "track",
        "dir": 1
      },
      {
        "x": 69,
        "y": 26,
        "type": "track",
        "dir": 3
      },
      {
        "x": 10,
        "y": 27,
        "type": "track",
        "dir": 1
      },
      {
        "x": 28,
        "y": 27,
        "type": "track",
        "dir": 3
      },
      {
        "x": 40,
        "y": 27,
        "type": "track",
        "dir": 1
      },
      {
        "x": 42,
        "y": 27,
        "type": "track",
        "dir": 1
      },
      {
        "x": 69,
        "y": 27,
        "type": "track",
        "dir": 3
      },
      {
        "x": 10,
        "y": 28,
        "type": "track",
        "dir": 1
      },
      {
        "x": 28,
        "y": 28,
        "type": "track",
        "dir": 3
      },
      {
        "x": 40,
        "y": 28,
        "type": "track",
        "dir": 1
      },
      {
        "x": 42,
        "y": 28,
        "type": "track",
        "dir": 1
      },
      {
        "x": 69,
        "y": 28,
        "type": "track",
        "dir": 3
      },
      {
        "x": 10,
        "y": 29,
        "type": "track",
        "dir": 1
      },
      {
        "x": 28,
        "y": 29,
        "type": "track",
        "dir": 3
      },
      {
        "x": 40,
        "y": 29,
        "type": "track",
        "dir": 1
      },
      {
        "x": 42,
        "y": 29,
        "type": "track",
        "dir": 1
      },
      {
        "x": 69,
        "y": 29,
        "type": "track",
        "dir": 3
      },
      {
        "x": 10,
        "y": 30,
        "type": "track",
        "dir": 1
      },
      {
        "x": 28,
        "y": 30,
        "type": "track",
        "dir": 3
      },
      {
        "x": 40,
        "y": 30,
        "type": "track",
        "dir": 1
      },
      {
        "x": 42,
        "y": 30,
        "type": "track",
        "dir": 0
      },
      {
        "x": 43,
        "y": 30,
        "type": "track",
        "dir": 0
      },
      {
        "x": 44,
        "y": 30,
        "type": "track",
        "dir": 0
      },
      {
        "x": 45,
        "y": 30,
        "type": "track",
        "dir": 0
      },
      {
        "x": 46,
        "y": 30,
        "type": "track",
        "dir": 0
      },
      {
        "x": 47,
        "y": 30,
        "type": "sink",
        "dir": 0,
        "label": "_a"
      },
      {
        "x": 69,
        "y": 30,
        "type": "track",
        "dir": 3
      },
      {
        "x": 10,
        "y": 31,
        "type": "track",
        "dir": 1
      },
      {
        "x": 28,
        "y": 31,
        "type": "track",
        "dir": 3
      },
      {
        "x": 40,
        "y": 31,
        "type": "track",
        "dir": 1
      },
      {
        "x": 69,
        "y": 31,
        "type": "track",
        "dir": 3
      },
      {
        "x": 10,
        "y": 32,
        "type": "track",
        "dir": 1
      },
      {
        "x": 21,
        "y": 32,
        "type": "track",
        "dir": 0
      },
      {
        "x": 22,
        "y": 32,
        "type": "track",
        "dir": 0
      },
      {
        "x": 23,
        "y": 32,
        "type": "track",
        "dir": 1
      },
      {
        "x": 28,
        "y": 32,
        "type": "track",
        "dir": 3
      },
      {
        "x": 40,
        "y": 32,
        "type": "track",
        "dir": 1
      },
      {
        "x": 69,
        "y": 32,
        "type": "track",
        "dir": 3
      },
      {
        "x": 10,
        "y": 33,
        "type": "track",
        "dir": 0
      },
      {
        "x": 11,
        "y": 33,
        "type": "track",
        "dir": 0
      },
      {
        "x": 12,
        "y": 33,
        "type": "track",
        "dir": 0
      },
      {
        "x": 13,
        "y": 33,
        "type": "track",
        "dir": 0
      },
      {
        "x": 14,
        "y": 33,
        "type": "track",
        "dir": 0
      },
      {
        "x": 15,
        "y": 33,
        "type": "track",
        "dir": 0
      },
      {
        "x": 16,
        "y": 33,
        "type": "track",
        "dir": 0
      },
      {
        "x": 17,
        "y": 33,
        "type": "track",
        "dir": 0
      },
      {
        "x": 18,
        "y": 33,
        "type": "track",
        "dir": 0
      },
      {
        "x": 19,
        "y": 33,
        "type": "track",
        "dir": 0
      },
      {
        "x": 20,
        "y": 33,
        "type": "track",
        "dir": 0
      },
      {
        "x": 21,
        "y": 33,
        "type": "cross",
        "dir": 0
      },
      {
        "x": 22,
        "y": 33,
        "type": "track",
        "dir": 0
      },
      {
        "x": 23,
        "y": 33,
        "type": "hold",
        "dir": 0
      },
      {
        "x": 24,
        "y": 33,
        "type": "track",
        "dir": 0
      },
      {
        "x": 25,
        "y": 33,
        "type": "track",
        "dir": 0
      },
      {
        "x": 26,
        "y": 33,
        "type": "track",
        "dir": 0
      },
      {
        "x": 27,
        "y": 33,
        "type": "track",
        "dir": 0
      },
      {
        "x": 28,
        "y": 33,
        "type": "track",
        "dir": 3
      },
      {
        "x": 40,
        "y": 33,
        "type": "track",
        "dir": 1
      },
      {
        "x": 69,
        "y": 33,
        "type": "track",
        "dir": 3
      },
      {
        "x": 21,
        "y": 34,
        "type": "track",
        "dir": 3
      },
      {
        "x": 40,
        "y": 34,
        "type": "track",
        "dir": 1
      },
      {
        "x": 69,
        "y": 34,
        "type": "track",
        "dir": 3
      },
      {
        "x": 21,
        "y": 35,
        "type": "track",
        "dir": 3
      },
      {
        "x": 40,
        "y": 35,
        "type": "track",
        "dir": 1
      },
      {
        "x": 69,
        "y": 35,
        "type": "track",
        "dir": 3
      },
      {
        "x": 21,
        "y": 36,
        "type": "track",
        "dir": 3
      },
      {
        "x": 40,
        "y": 36,
        "type": "track",
        "dir": 1
      },
      {
        "x": 69,
        "y": 36,
        "type": "track",
        "dir": 3
      },
      {
        "x": 21,
        "y": 37,
        "type": "track",
        "dir": 3
      },
      {
        "x": 40,
        "y": 37,
        "type": "track",
        "dir": 1
      },
      {
        "x": 69,
        "y": 37,
        "type": "track",
        "dir": 3
      },
      {
        "x": 21,
        "y": 38,
        "type": "track",
        "dir": 3
      },
      {
        "x": 40,
        "y": 38,
        "type": "track",
        "dir": 1
      },
      {
        "x": 69,
        "y": 38,
        "type": "track",
        "dir": 3
      },
      {
        "x": 21,
        "y": 39,
        "type": "track",
        "dir": 3
      },
      {
        "x": 40,
        "y": 39,
        "type": "track",
        "dir": 1
      },
      {
        "x": 69,
        "y": 39,
        "type": "track",
        "dir": 3
      },
      {
        "x": 21,
        "y": 40,
        "type": "track",
        "dir": 3
      },
      {
        "x": 40,
        "y": 40,
        "type": "track",
        "dir": 1
      },
      {
        "x": 69,
        "y": 40,
        "type": "track",
        "dir": 3
      },
      {
        "x": 21,
        "y": 41,
        "type": "track",
        "dir": 3
      },
      {
        "x": 40,
        "y": 41,
        "type": "track",
        "dir": 1
      },
      {
        "x": 69,
        "y": 41,
        "type": "track",
        "dir": 3
      },
      {
        "x": 21,
        "y": 42,
        "type": "track",
        "dir": 3
      },
      {
        "x": 40,
        "y": 42,
        "type": "track",
        "dir": 1
      },
      {
        "x": 69,
        "y": 42,
        "type": "track",
        "dir": 3
      },
      {
        "x": 21,
        "y": 43,
        "type": "track",
        "dir": 3
      },
      {
        "x": 40,
        "y": 43,
        "type": "track",
        "dir": 0
      },
      {
        "x": 41,
        "y": 43,
        "type": "track",
        "dir": 0
      },
      {
        "x": 42,
        "y": 43,
        "type": "track",
        "dir": 1
      },
      {
        "x": 69,
        "y": 43,
        "type": "track",
        "dir": 3
      },
      {
        "x": 3,
        "y": 44,
        "type": "source",
        "dir": 0,
        "label": "b"
      },
      {
        "x": 4,
        "y": 44,
        "type": "track",
        "dir": 0
      },
      {
        "x": 5,
        "y": 44,
        "type": "track",
        "dir": 0
      },
      {
        "x": 6,
        "y": 44,
        "type": "track",
        "dir": 0
      },
      {
        "x": 7,
        "y": 44,
        "type": "track",
        "dir": 0
      },
      {
        "x": 8,
        "y": 44,
        "type": "track",
        "dir": 0
      },
      {
        "x": 9,
        "y": 44,
        "type": "track",
        "dir": 0
      },
      {
        "x": 10,
        "y": 44,
        "type": "echo",
        "dir": 0
      },
      {
        "x": 11,
        "y": 44,
        "type": "track",
        "dir": 0
      },
      {
        "x": 12,
        "y": 44,
        "type": "track",
        "dir": 0
      },
      {
        "x": 13,
        "y": 44,
        "type": "track",
        "dir": 0
      },
      {
        "x": 14,
        "y": 44,
        "type": "track",
        "dir": 0
      },
      {
        "x": 15,
        "y": 44,
        "type": "track",
        "dir": 0
      },
      {
        "x": 16,
        "y": 44,
        "type": "track",
        "dir": 0
      },
      {
        "x": 17,
        "y": 44,
        "type": "track",
        "dir": 0
      },
      {
        "x": 18,
        "y": 44,
        "type": "track",
        "dir": 0
      },
      {
        "x": 19,
        "y": 44,
        "type": "track",
        "dir": 0
      },
      {
        "x": 20,
        "y": 44,
        "type": "track",
        "dir": 0
      },
      {
        "x": 21,
        "y": 44,
        "type": "cross",
        "dir": 0
      },
      {
        "x": 22,
        "y": 44,
        "type": "track",
        "dir": 0
      },
      {
        "x": 23,
        "y": 44,
        "type": "track",
        "dir": 0
      },
      {
        "x": 24,
        "y": 44,
        "type": "track",
        "dir": 0
      },
      {
        "x": 25,
        "y": 44,
        "type": "track",
        "dir": 0
      },
      {
        "x": 26,
        "y": 44,
        "type": "track",
        "dir": 0
      },
      {
        "x": 27,
        "y": 44,
        "type": "track",
        "dir": 0
      },
      {
        "x": 28,
        "y": 44,
        "type": "track",
        "dir": 0
      },
      {
        "x": 29,
        "y": 44,
        "type": "track",
        "dir": 0
      },
      {
        "x": 30,
        "y": 44,
        "type": "track",
        "dir": 0
      },
      {
        "x": 31,
        "y": 44,
        "type": "track",
        "dir": 0
      },
      {
        "x": 32,
        "y": 44,
        "type": "track",
        "dir": 0
      },
      {
        "x": 33,
        "y": 44,
        "type": "track",
        "dir": 0
      },
      {
        "x": 34,
        "y": 44,
        "type": "track",
        "dir": 0
      },
      {
        "x": 35,
        "y": 44,
        "type": "track",
        "dir": 0
      },
      {
        "x": 36,
        "y": 44,
        "type": "track",
        "dir": 0
      },
      {
        "x": 37,
        "y": 44,
        "type": "track",
        "dir": 0
      },
      {
        "x": 38,
        "y": 44,
        "type": "track",
        "dir": 0
      },
      {
        "x": 39,
        "y": 44,
        "type": "track",
        "dir": 0
      },
      {
        "x": 40,
        "y": 44,
        "type": "track",
        "dir": 0
      },
      {
        "x": 41,
        "y": 44,
        "type": "track",
        "dir": 0
      },
      {
        "x": 42,
        "y": 44,
        "type": "gate",
        "dir": 0
      },
      {
        "x": 43,
        "y": 44,
        "type": "track",
        "dir": 0
      },
      {
        "x": 44,
        "y": 44,
        "type": "track",
        "dir": 0
      },
      {
        "x": 45,
        "y": 44,
        "type": "track",
        "dir": 0
      },
      {
        "x": 46,
        "y": 44,
        "type": "track",
        "dir": 0
      },
      {
        "x": 47,
        "y": 44,
        "type": "track",
        "dir": 0
      },
      {
        "x": 48,
        "y": 44,
        "type": "track",
        "dir": 0
      },
      {
        "x": 49,
        "y": 44,
        "type": "track",
        "dir": 0
      },
      {
        "x": 50,
        "y": 44,
        "type": "track",
        "dir": 0
      },
      {
        "x": 51,
        "y": 44,
        "type": "track",
        "dir": 0
      },
      {
        "x": 52,
        "y": 44,
        "type": "track",
        "dir": 0
      },
      {
        "x": 53,
        "y": 44,
        "type": "track",
        "dir": 0
      },
      {
        "x": 54,
        "y": 44,
        "type": "track",
        "dir": 0
      },
      {
        "x": 55,
        "y": 44,
        "type": "track",
        "dir": 0
      },
      {
        "x": 56,
        "y": 44,
        "type": "track",
        "dir": 0
      },
      {
        "x": 57,
        "y": 44,
        "type": "track",
        "dir": 0
      },
      {
        "x": 58,
        "y": 44,
        "type": "track",
        "dir": 0
      },
      {
        "x": 59,
        "y": 44,
        "type": "track",
        "dir": 0
      },
      {
        "x": 60,
        "y": 44,
        "type": "track",
        "dir": 0
      },
      {
        "x": 61,
        "y": 44,
        "type": "track",
        "dir": 0
      },
      {
        "x": 62,
        "y": 44,
        "type": "track",
        "dir": 0
      },
      {
        "x": 63,
        "y": 44,
        "type": "track",
        "dir": 0
      },
      {
        "x": 64,
        "y": 44,
        "type": "track",
        "dir": 0
      },
      {
        "x": 65,
        "y": 44,
        "type": "sink",
        "dir": 0,
        "label": "_b"
      },
      {
        "x": 69,
        "y": 44,
        "type": "track",
        "dir": 3
      },
      {
        "x": 10,
        "y": 45,
        "type": "track",
        "dir": 0
      },
      {
        "x": 11,
        "y": 45,
        "type": "track",
        "dir": 0
      },
      {
        "x": 12,
        "y": 45,
        "type": "track",
        "dir": 0
      },
      {
        "x": 13,
        "y": 45,
        "type": "track",
        "dir": 0
      },
      {
        "x": 14,
        "y": 45,
        "type": "track",
        "dir": 0
      },
      {
        "x": 15,
        "y": 45,
        "type": "track",
        "dir": 0
      },
      {
        "x": 16,
        "y": 45,
        "type": "track",
        "dir": 0
      },
      {
        "x": 17,
        "y": 45,
        "type": "track",
        "dir": 0
      },
      {
        "x": 18,
        "y": 45,
        "type": "track",
        "dir": 0
      },
      {
        "x": 19,
        "y": 45,
        "type": "track",
        "dir": 0
      },
      {
        "x": 20,
        "y": 45,
        "type": "track",
        "dir": 0
      },
      {
        "x": 21,
        "y": 45,
        "type": "track",
        "dir": 3
      },
      {
        "x": 42,
        "y": 45,
        "type": "track",
        "dir": 1
      },
      {
        "x": 69,
        "y": 45,
        "type": "track",
        "dir": 3
      },
      {
        "x": 42,
        "y": 46,
        "type": "track",
        "dir": 1
      },
      {
        "x": 69,
        "y": 46,
        "type": "track",
        "dir": 3
      },
      {
        "x": 42,
        "y": 47,
        "type": "track",
        "dir": 1
      },
      {
        "x": 69,
        "y": 47,
        "type": "track",
        "dir": 3
      },
      {
        "x": 42,
        "y": 48,
        "type": "track",
        "dir": 1
      },
      {
        "x": 69,
        "y": 48,
        "type": "track",
        "dir": 3
      },
      {
        "x": 42,
        "y": 49,
        "type": "track",
        "dir": 1
      },
      {
        "x": 69,
        "y": 49,
        "type": "track",
        "dir": 3
      },
      {
        "x": 42,
        "y": 50,
        "type": "track",
        "dir": 1
      },
      {
        "x": 69,
        "y": 50,
        "type": "track",
        "dir": 3
      },
      {
        "x": 42,
        "y": 51,
        "type": "track",
        "dir": 1
      },
      {
        "x": 69,
        "y": 51,
        "type": "track",
        "dir": 3
      },
      {
        "x": 42,
        "y": 52,
        "type": "track",
        "dir": 1
      },
      {
        "x": 69,
        "y": 52,
        "type": "track",
        "dir": 3
      },
      {
        "x": 42,
        "y": 53,
        "type": "track",
        "dir": 1
      },
      {
        "x": 69,
        "y": 53,
        "type": "track",
        "dir": 3
      },
      {
        "x": 42,
        "y": 54,
        "type": "track",
        "dir": 1
      },
      {
        "x": 69,
        "y": 54,
        "type": "track",
        "dir": 3
      },
      {
        "x": 42,
        "y": 55,
        "type": "track",
        "dir": 0
      },
      {
        "x": 43,
        "y": 55,
        "type": "track",
        "dir": 0
      },
      {
        "x": 44,
        "y": 55,
        "type": "track",
        "dir": 0
      },
      {
        "x": 45,
        "y": 55,
        "type": "track",
        "dir": 0
      },
      {
        "x": 46,
        "y": 55,
        "type": "track",
        "dir": 0
      },
      {
        "x": 47,
        "y": 55,
        "type": "track",
        "dir": 0
      },
      {
        "x": 48,
        "y": 55,
        "type": "track",
        "dir": 0
      },
      {
        "x": 49,
        "y": 55,
        "type": "track",
        "dir": 0
      },
      {
        "x": 50,
        "y": 55,
        "type": "track",
        "dir": 0
      },
      {
        "x": 51,
        "y": 55,
        "type": "track",
        "dir": 0
      },
      {
        "x": 52,
        "y": 55,
        "type": "track",
        "dir": 0
      },
      {
        "x": 53,
        "y": 55,
        "type": "track",
        "dir": 0
      },
      {
        "x": 54,
        "y": 55,
        "type": "track",
        "dir": 0
      },
      {
        "x": 55,
        "y": 55,
        "type": "track",
        "dir": 0
      },
      {
        "x": 57,
        "y": 55,
        "type": "track",
        "dir": 0
      },
      {
        "x": 58,
        "y": 55,
        "type": "track",
        "dir": 0
      },
      {
        "x": 59,
        "y": 55,
        "type": "track",
        "dir": 0
      },
      {
        "x": 60,
        "y": 55,
        "type": "track",
        "dir": 0
      },
      {
        "x": 61,
        "y": 55,
        "type": "track",
        "dir": 0
      },
      {
        "x": 62,
        "y": 55,
        "type": "track",
        "dir": 0
      },
      {
        "x": 63,
        "y": 55,
        "type": "track",
        "dir": 0
      },
      {
        "x": 64,
        "y": 55,
        "type": "track",
        "dir": 0
      },
      {
        "x": 65,
        "y": 55,
        "type": "track",
        "dir": 0
      },
      {
        "x": 66,
        "y": 55,
        "type": "track",
        "dir": 0
      },
      {
        "x": 67,
        "y": 55,
        "type": "track",
        "dir": 0
      },
      {
        "x": 68,
        "y": 55,
        "type": "track",
        "dir": 0
      },
      {
        "x": 69,
        "y": 55,
        "type": "track",
        "dir": 3
      }
    ]
  },
  "05-returns": {
    "width": 31,
    "height": 14,
    "seeds": [
      {
        "port": "seed0",
        "value": 1,
        "at": 0
      },
      {
        "port": "seed1",
        "value": 2,
        "at": 0
      }
    ],
    "fixedCells": [
      {
        "x": 3,
        "y": 6,
        "type": "source",
        "dir": 0,
        "label": "seed0"
      },
      {
        "x": 4,
        "y": 6,
        "type": "track",
        "dir": 0
      },
      {
        "x": 5,
        "y": 6,
        "type": "track",
        "dir": 0
      },
      {
        "x": 6,
        "y": 6,
        "type": "echo",
        "dir": 0
      },
      {
        "x": 7,
        "y": 6,
        "type": "track",
        "dir": 0
      },
      {
        "x": 8,
        "y": 6,
        "type": "sink",
        "dir": 0,
        "label": "pulse0"
      },
      {
        "x": 6,
        "y": 7,
        "type": "track",
        "dir": 1
      },
      {
        "x": 6,
        "y": 8,
        "type": "track",
        "dir": 2
      },
      {
        "x": 4,
        "y": 8,
        "type": "track",
        "dir": 3
      },
      {
        "x": 4,
        "y": 7,
        "type": "track",
        "dir": 3
      },
      {
        "x": 16,
        "y": 6,
        "type": "source",
        "dir": 0,
        "label": "seed1"
      },
      {
        "x": 17,
        "y": 6,
        "type": "track",
        "dir": 0
      },
      {
        "x": 18,
        "y": 6,
        "type": "track",
        "dir": 0
      },
      {
        "x": 19,
        "y": 6,
        "type": "echo",
        "dir": 0
      },
      {
        "x": 20,
        "y": 6,
        "type": "track",
        "dir": 0
      },
      {
        "x": 21,
        "y": 6,
        "type": "sink",
        "dir": 0,
        "label": "pulse1"
      },
      {
        "x": 19,
        "y": 7,
        "type": "track",
        "dir": 1
      },
      {
        "x": 19,
        "y": 8,
        "type": "track",
        "dir": 2
      },
      {
        "x": 17,
        "y": 8,
        "type": "track",
        "dir": 3
      },
      {
        "x": 17,
        "y": 7,
        "type": "track",
        "dir": 3
      }
    ]
  },
  "06-twin-sevens": {
    "width": 18,
    "height": 12,
    "seeds": [],
    "fixedCells": [
      {
        "x": 5,
        "y": 2,
        "type": "source",
        "dir": 1,
        "label": "choice"
      },
      {
        "x": 5,
        "y": 3,
        "type": "track",
        "dir": 1
      },
      {
        "x": 5,
        "y": 4,
        "type": "track",
        "dir": 1
      },
      {
        "x": 2,
        "y": 5,
        "type": "source",
        "dir": 0,
        "label": "data"
      },
      {
        "x": 3,
        "y": 5,
        "type": "track",
        "dir": 0
      },
      {
        "x": 4,
        "y": 5,
        "type": "track",
        "dir": 0
      },
      {
        "x": 5,
        "y": 5,
        "type": "gate",
        "dir": 0
      },
      {
        "x": 6,
        "y": 5,
        "type": "track",
        "dir": 0
      },
      {
        "x": 7,
        "y": 5,
        "type": "track",
        "dir": 0
      },
      {
        "x": 9,
        "y": 5,
        "type": "track",
        "dir": 0
      },
      {
        "x": 10,
        "y": 5,
        "type": "track",
        "dir": 0
      },
      {
        "x": 11,
        "y": 5,
        "type": "track",
        "dir": 0
      },
      {
        "x": 12,
        "y": 5,
        "type": "track",
        "dir": 0
      },
      {
        "x": 13,
        "y": 5,
        "type": "track",
        "dir": 0
      },
      {
        "x": 14,
        "y": 5,
        "type": "track",
        "dir": 0
      },
      {
        "x": 15,
        "y": 5,
        "type": "sink",
        "dir": 0,
        "label": "out"
      },
      {
        "x": 5,
        "y": 6,
        "type": "track",
        "dir": 1
      },
      {
        "x": 12,
        "y": 6,
        "type": "track",
        "dir": 3
      },
      {
        "x": 5,
        "y": 7,
        "type": "track",
        "dir": 1
      },
      {
        "x": 12,
        "y": 7,
        "type": "track",
        "dir": 3
      },
      {
        "x": 5,
        "y": 8,
        "type": "track",
        "dir": 0
      },
      {
        "x": 6,
        "y": 8,
        "type": "track",
        "dir": 0
      },
      {
        "x": 7,
        "y": 8,
        "type": "track",
        "dir": 0
      },
      {
        "x": 9,
        "y": 8,
        "type": "track",
        "dir": 0
      },
      {
        "x": 10,
        "y": 8,
        "type": "track",
        "dir": 0
      },
      {
        "x": 11,
        "y": 8,
        "type": "track",
        "dir": 0
      },
      {
        "x": 12,
        "y": 8,
        "type": "track",
        "dir": 3
      }
    ]
  }
};
