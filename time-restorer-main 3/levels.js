const LEVELS = [
  {
    "name": "Stonehenge",
    "place": "United Kingdom",
    "task": "Fit both joint stones, then set the lintel across the uprights.",
    "record": "Stonehenge’s builders shaped joints to connect the horizontal lintels to the uprights.",
    "scene": "assets/scene-1.webp",
    "thumb": "assets/thumb-1.webp",
    "parts": [
      {
        "name": "Left joint stone",
        "polygon": [
          [
            29.95,
            7.7
          ],
          [
            35.55,
            8.0
          ],
          [
            35.62,
            13.9
          ],
          [
            34.95,
            15.12
          ],
          [
            30.07,
            14.93
          ]
        ],
        "bounds": [
          29.8444976076555,
          7.545164718384697,
          5.921052631578947,
          7.863974495217853
        ],
        "needs": [],
        "piece": "assets/component-1-0.webp",
        "photo": "assets/installed-1-0.webp"
      },
      {
        "name": "Right joint stone",
        "polygon": [
          [
            64.45,
            8.2
          ],
          [
            70.68,
            8.14
          ],
          [
            70.12,
            11.35
          ],
          [
            70.11,
            14.89
          ],
          [
            64.52,
            15.1
          ]
        ],
        "bounds": [
          64.35406698564593,
          7.970244420828905,
          6.4593301435406705,
          7.438894792773645
        ],
        "needs": [],
        "piece": "assets/component-1-1.webp",
        "photo": "assets/installed-1-1.webp"
      },
      {
        "name": "Spanning lintel",
        "polygon": [
          [
            27.6,
            8.1
          ],
          [
            28.13,
            4.55
          ],
          [
            29.75,
            2.95
          ],
          [
            35.25,
            2.38
          ],
          [
            47,
            2.65
          ],
          [
            63.5,
            2.24
          ],
          [
            72.36,
            2.65
          ],
          [
            73.42,
            3.78
          ],
          [
            73.66,
            6.06
          ],
          [
            72.76,
            9.08
          ],
          [
            71.88,
            10.0
          ],
          [
            65.0,
            10.45
          ],
          [
            54,
            10.88
          ],
          [
            42,
            10.46
          ],
          [
            30.5,
            10.31
          ],
          [
            28.72,
            9.7
          ]
        ],
        "bounds": [
          27.51196172248804,
          2.1253985122210417,
          46.291866028708135,
          9.032943676939425
        ],
        "needs": [
          0,
          1
        ],
        "piece": "assets/component-1-2.webp",
        "photo": "assets/installed-1-2.webp"
      }
    ]
  },
  {
    "name": "Great Wall",
    "place": "China",
    "task": "Rebuild the parapet from the lower course to the coping stones.",
    "record": "Courses of masonry carry the wall’s weight down into the rampart. The stones along the top shield the masonry below.",
    "scene": "assets/scene-2.webp",
    "thumb": "assets/thumb-2.webp",
    "parts": [
      {
        "name": "Lower brick course",
        "polygon": [
          [
            40.68,
            49.4
          ],
          [
            62.17,
            49.06
          ],
          [
            61.95,
            54.2
          ],
          [
            62.32,
            57.55
          ],
          [
            40.94,
            57.54
          ]
        ],
        "bounds": [
          40.610047846889955,
          48.88416578108396,
          21.830143540669855,
          8.926673751328375
        ],
        "needs": [],
        "piece": "assets/component-2-0.webp",
        "photo": "assets/installed-2-0.webp"
      },
      {
        "name": "Upper brick course",
        "polygon": [
          [
            40.5,
            41.5
          ],
          [
            62.61,
            41.21
          ],
          [
            62.17,
            49.27
          ],
          [
            40.74,
            49.64
          ]
        ],
        "bounds": [
          40.430622009569376,
          41.0201912858661,
          22.30861244019139,
          8.926673751328375
        ],
        "needs": [
          0
        ],
        "piece": "assets/component-2-1.webp",
        "photo": "assets/installed-2-1.webp"
      },
      {
        "name": "Parapet coping",
        "polygon": [
          [
            40.25,
            38.7
          ],
          [
            42,
            37.59
          ],
          [
            55,
            37.66
          ],
          [
            62.44,
            37.4
          ],
          [
            62.81,
            41.42
          ],
          [
            59.3,
            42.05
          ],
          [
            50.6,
            42.23
          ],
          [
            40.48,
            42.1
          ]
        ],
        "bounds": [
          40.131578947368425,
          37.19447396386823,
          22.84688995215311,
          5.313496280552603
        ],
        "needs": [
          1
        ],
        "piece": "assets/component-2-2.webp",
        "photo": "assets/installed-2-2.webp"
      }
    ]
  },
  {
    "name": "Giza Pyramid",
    "place": "Egypt",
    "task": "Fit three limestone casing stones into the sloping face.",
    "record": "Fine limestone casing stones once gave the pyramid its smooth outer surface. Their angled faces continued the slope of the courses above.",
    "scene": "assets/scene-3.webp",
    "thumb": "assets/thumb-3.webp",
    "parts": [
      {
        "name": "Left bevel casing stone",
        "polygon": [
          [
            30.1,
            25.8
          ],
          [
            40.35,
            26.9
          ],
          [
            36.2,
            67.9
          ],
          [
            19.97,
            69.58
          ]
        ],
        "bounds": [
          19.85645933014354,
          25.61105207226355,
          20.63397129186603,
          44.208289054197664
        ],
        "needs": [],
        "piece": "assets/component-3-0.webp",
        "photo": "assets/installed-3-0.webp"
      },
      {
        "name": "Centre casing stone",
        "polygon": [
          [
            40.46,
            26.91
          ],
          [
            50.95,
            28.16
          ],
          [
            53.35,
            66.09
          ],
          [
            36.37,
            67.85
          ]
        ],
        "bounds": [
          36.303827751196174,
          26.78002125398512,
          17.22488038277512,
          41.33900106269925
        ],
        "needs": [],
        "piece": "assets/component-3-1.webp",
        "photo": "assets/installed-3-1.webp"
      },
      {
        "name": "Right bevel casing stone",
        "polygon": [
          [
            51.04,
            28.18
          ],
          [
            60.8,
            29.4
          ],
          [
            70.28,
            64.9
          ],
          [
            53.5,
            66.06
          ]
        ],
        "bounds": [
          50.95693779904307,
          28.055260361317746,
          19.497607655502392,
          38.257173219978746
        ],
        "needs": [],
        "piece": "assets/component-3-2.webp",
        "photo": "assets/installed-3-2.webp"
      }
    ]
  },
  {
    "name": "Chichén Itzá",
    "place": "Mexico",
    "task": "Restore the stairway from the lowest tread upward.",
    "record": "El Castillo’s stairways rise through the terraces to the summit temple. Each tread lines up with the stonework on either side.",
    "scene": "assets/scene-4.webp",
    "thumb": "assets/thumb-4.webp",
    "parts": [
      {
        "name": "Lower stair tread",
        "polygon": [
          [
            41.47,
            48.53
          ],
          [
            76.4,
            49.32
          ],
          [
            77.13,
            57.75
          ],
          [
            78.89,
            65.66
          ],
          [
            39.95,
            63.75
          ],
          [
            40.52,
            58.12
          ]
        ],
        "bounds": [
          39.83253588516747,
          48.35281615302869,
          39.23444976076555,
          17.534537725823593
        ],
        "needs": [],
        "piece": "assets/component-4-0.webp",
        "photo": "assets/installed-4-0.webp"
      },
      {
        "name": "Middle stair tread",
        "polygon": [
          [
            43.48,
            39.03
          ],
          [
            74.42,
            38.64
          ],
          [
            75.76,
            47.98
          ],
          [
            76.34,
            49.3
          ],
          [
            41.51,
            48.53
          ],
          [
            43.15,
            46.33
          ]
        ],
        "bounds": [
          41.44736842105263,
          38.46971307120085,
          35.047846889952154,
          11.052072263549416
        ],
        "needs": [
          0
        ],
        "piece": "assets/component-4-1.webp",
        "photo": "assets/installed-4-1.webp"
      },
      {
        "name": "Upper stair tread",
        "polygon": [
          [
            46.4,
            30.13
          ],
          [
            72.71,
            29.47
          ],
          [
            73.06,
            35.57
          ],
          [
            74.51,
            38.58
          ],
          [
            43.59,
            39.0
          ],
          [
            45.56,
            37.34
          ]
        ],
        "bounds": [
          43.48086124401914,
          29.330499468650373,
          31.16028708133971,
          9.883103081827842
        ],
        "needs": [
          1
        ],
        "piece": "assets/component-4-2.webp",
        "photo": "assets/installed-4-2.webp"
      }
    ]
  },
  {
    "name": "Parthenon",
    "place": "Greece",
    "task": "Rebuild the missing marble relief above the columns.",
    "record": "Sculptures once filled the triangular pediments above the Parthenon’s columns. A low plinth supported the figures.",
    "scene": "assets/scene-5.webp",
    "thumb": "assets/thumb-5.webp",
    "parts": [
      {
        "name": "Marble relief plinth",
        "polygon": [
          [
            43.45,
            33.0
          ],
          [
            60.4,
            33.48
          ],
          [
            60.39,
            38.54
          ],
          [
            43.4,
            37.42
          ]
        ],
        "bounds": [
          43.301435406698566,
          32.83740701381509,
          17.22488038277512,
          5.951115834218916
        ],
        "needs": [],
        "piece": "assets/component-5-0.webp",
        "photo": "assets/installed-5-0.webp"
      },
      {
        "name": "Sculpted marble relief",
        "polygon": [
          [
            48.88,
            23.43
          ],
          [
            56.6,
            23.69
          ],
          [
            57.19,
            25.47
          ],
          [
            57.52,
            27.85
          ],
          [
            58.61,
            30.99
          ],
          [
            60.36,
            31.35
          ],
          [
            60.4,
            33.59
          ],
          [
            43.45,
            33.13
          ],
          [
            43.48,
            30.2
          ],
          [
            45.62,
            30.13
          ],
          [
            46.57,
            28.01
          ],
          [
            47.64,
            26.82
          ]
        ],
        "bounds": [
          43.36124401913876,
          23.273113708820404,
          17.165071770334926,
          10.626992561105206
        ],
        "needs": [
          0
        ],
        "piece": "assets/component-5-1.webp",
        "photo": "assets/installed-5-1.webp"
      },
      {
        "name": "Pediment cap fragment",
        "polygon": [
          [
            50.77,
            17.26
          ],
          [
            54.82,
            17.26
          ],
          [
            55.15,
            19.27
          ],
          [
            55.66,
            21.13
          ],
          [
            56.61,
            23.62
          ],
          [
            55.46,
            24.76
          ],
          [
            51.29,
            24.23
          ],
          [
            49.02,
            23.57
          ],
          [
            49.78,
            21.61
          ]
        ],
        "bounds": [
          48.92344497607656,
          17.109458023379386,
          7.834928229665072,
          7.863974495217853
        ],
        "needs": [
          1
        ],
        "piece": "assets/component-5-2.webp",
        "photo": "assets/installed-5-2.webp"
      }
    ]
  },
  {
    "name": "Colosseum",
    "place": "Italy",
    "task": "Set the two wedge stones, then close the arch with the keystone.",
    "record": "Wedge-shaped voussoirs transfer the arch’s load into its supports. The keystone closes the ring at the crown.",
    "scene": "assets/scene-6.webp",
    "thumb": "assets/thumb-6.webp",
    "parts": [
      {
        "name": "Left arch voussoir",
        "polygon": [
          [
            37.3,
            17.6
          ],
          [
            44.8,
            14.1
          ],
          [
            47.17,
            30.4
          ],
          [
            40.97,
            31.46
          ]
        ],
        "bounds": [
          37.20095693779905,
          13.921360255047821,
          10.107655502392344,
          17.85334750265675
        ],
        "needs": [],
        "piece": "assets/component-6-0.webp",
        "photo": "assets/installed-6-0.webp"
      },
      {
        "name": "Right arch voussoir",
        "polygon": [
          [
            55.92,
            14.6
          ],
          [
            63.23,
            17.98
          ],
          [
            59.33,
            31.56
          ],
          [
            53.57,
            30.16
          ]
        ],
        "bounds": [
          53.4688995215311,
          14.452709883103083,
          9.92822966507177,
          17.32199787460149
        ],
        "needs": [],
        "piece": "assets/component-6-1.webp",
        "photo": "assets/installed-6-1.webp"
      },
      {
        "name": "Arch keystone",
        "polygon": [
          [
            44.88,
            11.82
          ],
          [
            50.46,
            11.62
          ],
          [
            55.94,
            11.88
          ],
          [
            54.69,
            22.61
          ],
          [
            53.58,
            30.71
          ],
          [
            47.22,
            30.65
          ],
          [
            46.05,
            23.75
          ]
        ],
        "bounds": [
          44.79665071770335,
          11.477151965993624,
          11.303827751196172,
          19.44739638682253
        ],
        "needs": [
          0,
          1
        ],
        "piece": "assets/component-6-2.webp",
        "photo": "assets/installed-6-2.webp"
      }
    ]
  },
  {
    "name": "Machu Picchu",
    "place": "Peru",
    "task": "Match the three interlocking andesite stones to the terrace wall.",
    "record": "Inca masons shaped neighbouring stones to lock together. The wall’s irregular joints follow the edges of the individual stones.",
    "scene": "assets/scene-7.webp",
    "thumb": "assets/thumb-7.webp",
    "parts": [
      {
        "name": "Lower stepped ashlar",
        "polygon": [
          [
            32.61,
            45.45
          ],
          [
            37.62,
            44.32
          ],
          [
            40.7,
            46.7
          ],
          [
            45.43,
            44.97
          ],
          [
            52.59,
            44.35
          ],
          [
            51.11,
            53.9
          ],
          [
            34.35,
            55.55
          ]
        ],
        "bounds": [
          32.535885167464116,
          44.208289054197664,
          20.215311004784688,
          11.583421891604676
        ],
        "needs": [],
        "piece": "assets/component-7-0.webp",
        "photo": "assets/installed-7-0.webp"
      },
      {
        "name": "Notched left ashlar",
        "polygon": [
          [
            40.13,
            25.68
          ],
          [
            46.08,
            25.87
          ],
          [
            45.18,
            32.64
          ],
          [
            43.1,
            37.64
          ],
          [
            45.26,
            44.9
          ],
          [
            40.72,
            46.62
          ],
          [
            37.6,
            44.17
          ],
          [
            32.68,
            45.25
          ],
          [
            37.73,
            40.64
          ],
          [
            38.74,
            33.62
          ]
        ],
        "bounds": [
          32.59569377990431,
          25.5047821466525,
          13.636363636363635,
          21.360255047821468
        ],
        "needs": [],
        "piece": "assets/component-7-1.webp",
        "photo": "assets/installed-7-1.webp"
      },
      {
        "name": "Sloping right ashlar",
        "polygon": [
          [
            46.19,
            25.86
          ],
          [
            47.09,
            25.86
          ],
          [
            48.12,
            29.87
          ],
          [
            51.02,
            32.15
          ],
          [
            55.0,
            32.17
          ],
          [
            53.02,
            37.8
          ],
          [
            52.62,
            44.16
          ],
          [
            45.46,
            44.86
          ],
          [
            43.3,
            37.62
          ],
          [
            45.36,
            32.7
          ]
        ],
        "bounds": [
          43.18181818181818,
          25.717321997874603,
          11.961722488038278,
          19.44739638682253
        ],
        "needs": [],
        "piece": "assets/component-7-2.webp",
        "photo": "assets/installed-7-2.webp"
      }
    ]
  },
  {
    "name": "Angkor Wat",
    "place": "Cambodia",
    "task": "Reassemble the three carved sections of the doorway lintel.",
    "record": "Carved sandstone lintels frame the passage into temple galleries. These three segments reconnect the lotus relief above the doorway.",
    "scene": "assets/scene-8.webp",
    "thumb": "assets/thumb-8.webp",
    "parts": [
      {
        "name": "Left lotus vine",
        "polygon": [
          [
            37.48,
            6.48
          ],
          [
            43.9,
            7.06
          ],
          [
            44.16,
            12.89
          ],
          [
            43.56,
            20.59
          ],
          [
            39.63,
            20.35
          ],
          [
            38.65,
            18.41
          ],
          [
            34.22,
            18.13
          ],
          [
            34.24,
            12.58
          ],
          [
            37.51,
            12.64
          ]
        ],
        "bounds": [
          34.15071770334928,
          6.269925611052073,
          10.167464114832537,
          14.558979808714135
        ],
        "needs": [],
        "piece": "assets/component-8-0.webp",
        "photo": "assets/installed-8-0.webp"
      },
      {
        "name": "Lotus medallion",
        "polygon": [
          [
            44.0,
            7.06
          ],
          [
            55.6,
            7.25
          ],
          [
            55.15,
            13.94
          ],
          [
            55.71,
            20.25
          ],
          [
            43.65,
            20.57
          ],
          [
            44.26,
            12.89
          ]
        ],
        "bounds": [
          43.54066985645933,
          6.9075451647183845,
          12.320574162679426,
          13.921360255047821
        ],
        "needs": [],
        "piece": "assets/component-8-1.webp",
        "photo": "assets/installed-8-1.webp"
      },
      {
        "name": "Right lotus vine",
        "polygon": [
          [
            55.7,
            7.25
          ],
          [
            62.37,
            6.59
          ],
          [
            62.73,
            12.36
          ],
          [
            65.11,
            12.5
          ],
          [
            65.03,
            17.9
          ],
          [
            60.08,
            18.05
          ],
          [
            59.58,
            20.12
          ],
          [
            55.83,
            20.24
          ],
          [
            55.27,
            13.94
          ]
        ],
        "bounds": [
          55.20334928229666,
          6.482465462274177,
          10.047846889952153,
          14.027630180658873
        ],
        "needs": [],
        "piece": "assets/component-8-2.webp",
        "photo": "assets/installed-8-2.webp"
      }
    ]
  }
];
