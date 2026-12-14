/** One-off step after loading the demo workspace: fill in the FORGE outputs with the app's own engine. */
import { RiskCalculationService } from '../services/engines/riskCalculationService'
import { prisma } from '../config/db'
import { runAsDemo } from '../demo/context'

runAsDemo(async () => {
  const svc = new RiskCalculationService()
  const crises: any[] = await prisma.crisis.findMany()
  for (let i = 0; i < crises.length; i += 8) {
    await Promise.all(crises.slice(i, i + 8).map(async c => {
      const out: any = await svc.computeForge({ ...c, tRemain: 6, tTotal: 12 })
      await prisma.crisis.update({ where: { id: c.id }, data: out })
    }))
  }
  console.log(`FORGE outputs computed for ${crises.length} crises`)
  process.exit(0)
})
