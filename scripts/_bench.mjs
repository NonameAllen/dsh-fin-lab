import { analyze } from '../lib/quant.js'
const a = await analyze('600519')
console.log('benchmark:', JSON.stringify(a.benchmark))
