import { MASTERS } from '../fixtures.mjs';
import { CASES } from '../investigations.mjs';

const twins = CASES.find(entry => entry.id === '06-twin-sevens');
const tides = MASTERS.find(entry => entry.id === 'rhythm');

// Both silent specimens use this same inlet, outlet and external zero.
// Their middle tile is the only physical difference.
function well(middle) {
  return {
    format:'rill/1', width:7, height:7, seeds:[],
    cells:[
      {x:2,y:3,type:'source',dir:0,label:'data'},
      {x:3,y:3,type:middle,dir:0},
      {x:4,y:3,type:'sink',dir:0,label:'out'},
    ],
  };
}

export const STAGE_INSTRUMENTS = [
  {
    id:'twin-sevens', stageKind:'twin', title:'同值之证',
    description:'两滴 7 在同一出口相遇。拖动两处迟滞室，看哪一滴先到。',
    file:twins.file, referenceFile:twins.referenceFile, demo:twins.ordinary,
    comparison:twins.comparison, editable:twins.editable, allowed:['delay','track'],
    budget:28,
  },
  {
    id:'three-tides', stageKind:'tides', title:'三重潮汐',
    description:'三个回路各以 11、13、17 拍返回。拖动迟滞室，改变一道潮汐。',
    file:tides.file, demo:tides.demo, editable:[{x:5,y:8},{x:18,y:8},{x:31,y:8}],
    allowed:['delay','track'], budget:192,
  },
  {
    id:'silent-starvation', stageKind:'silent', title:'静默之井',
    description:'数据已经抵达，许可始终没有来。将蓄留井换成导轨，零值珠滴便会抵达出口。',
    blueprint:well('hold'), reference:well('track'), demo:[{port:'data',value:0,at:0}],
    comparison:{matchValue:true,matchTick:true,matchLineage:false,ports:['out']},
    editable:[{x:3,y:3}], allowed:['hold','track'], budget:16,
  },
];
