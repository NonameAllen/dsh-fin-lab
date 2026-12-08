import { reset } from '../lib/portfolio.js'
const s = await reset(100000)
console.log('reset ->', s.cash, s.positions.length)
