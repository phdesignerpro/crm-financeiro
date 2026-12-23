import { FileText } from 'lucide-react'

export default function Media({ asset, className = '' }: { asset: { url: string; mime: string; name: string }; className?: string }) {
  if (asset.mime.startsWith('image/')) return <img src={asset.url} alt={asset.name} loading="lazy" className={`rounded-lg object-contain ${className}`} />
  if (asset.mime.startsWith('video/')) return <video src={asset.url} controls preload="metadata" className={`rounded-lg ${className}`} />
  return <a href={asset.url} download className="flex items-center gap-2 text-sm text-brand-ink underline"><FileText size={16} />{asset.name}</a>
}
