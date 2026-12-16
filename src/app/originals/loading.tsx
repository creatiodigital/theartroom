import { ORIGINALS_SUBTITLE } from '@/components/originalsPage/copy'
import { GridPageLoading } from '@/components/ui/Skeleton'

/** The real title and line, then placeholder works, as Prints. */
export default function Loading() {
  return <GridPageLoading title="Originals" subtitle={ORIGINALS_SUBTITLE} />
}
