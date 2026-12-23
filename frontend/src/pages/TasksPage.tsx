import TaskViews from '../components/TaskViews'
import { PageHeader } from '../components/ui'

export default function TasksPage() {
  return (
    <>
      <PageHeader title="Tarefas" description="Organize seus afazeres e prioridades. Para criar, abra o projeto." />
      <TaskViews showProject />
    </>
  )
}
