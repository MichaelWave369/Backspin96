// Presentation mapping only. Audio, receipts and scripted plans always use
// canonical A-left/B-right coordinates. Switching direction never changes gain.
export function physicalCross(value,hamster=false){
  if(typeof value!=='number'||!Number.isFinite(value)||value< -1||value>1)throw Error('Crossfader value outside range.')
  return value===0?0:hamster?-value:value
}
export const logicalCross=physicalCross
