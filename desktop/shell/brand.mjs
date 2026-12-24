import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Resvg } from '@resvg/resvg-js'
import { NtExecutable, NtExecutableResource, Resource, Data } from 'resedit'

const [folder, version] = process.argv.slice(2)
const icon = readFileSync(new URL('../../apps/skilltape-console/src/assets/skilltape.svg', import.meta.url))
const render = value => new Resvg(icon, {fitTo: {mode: 'width', value}}).render().asPng()
writeFileSync(join(folder, 'resources/app/icon.png'), render(256))
if (process.platform === 'win32') {
  const path = join(folder, 'SkillTape.exe')
  const exe = NtExecutable.from(readFileSync(path), {ignoreCert: true})
  const resources = NtExecutableResource.from(exe)
  const icons = [16, 24, 32, 48, 64, 128, 256].map(size => new Data.RawIconItem(render(size), size, size, 32))
  const groups = Resource.IconGroupEntry.fromEntries(resources.entries)
  for (const group of groups) {
    Resource.IconGroupEntry.replaceIconsForResource(resources.entries, group.id, group.lang, icons)
  }
  for (const info of Resource.VersionInfo.fromEntries(resources.entries)) {
    info.setFileVersion(version)
    info.setProductVersion(version)
    for (const language of info.getAllLanguagesForStringValues()) {
      info.setStringValues(language, {ProductName: 'SkillTape', CompanyName: 'Chumaniac',
        FileDescription: 'SkillTape', OriginalFilename: 'SkillTape.exe', InternalName: 'SkillTape'})
    }
    info.outputToResourceEntries(resources.entries)
  }
  resources.outputResource(exe)
  writeFileSync(path, Buffer.from(exe.generate()))
}
