interface Props {
  status: string
  isBusy: boolean
}

export default function StatusBar({ status, isBusy }: Props) {
  return (
    <div className={`status-bar${isBusy ? ' busy' : ''}`}>
      <span className="status">{status || 'idle'}</span>
    </div>
  )
}
