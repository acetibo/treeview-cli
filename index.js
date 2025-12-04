#!/usr/bin/env node
const fs = require('fs')
const path = require('path')
const chalk = require('chalk')
// Pour clipboardy v5+, on utilise l'import dynamique
let clipboardy
const readline = require('readline')

// Liste des dossiers à ignorer
let SKIP_DIRS = new Set([
  'node_modules',
  '.git',
  'dist',
  'build',
  'vendor',
  'logs',
  'tmp',
  'cache',
  'data',
  'public',
])

// Couleurs
const COLOR = {
  dir: chalk.blue.bold,
  file: chalk.green,
  special: chalk.yellow.bold,
  info: chalk.cyan.bold,
}

// Animation de chargement
async function showLoadingDots(message, task) {
  const spins = ['·   ', '··  ', '··· ', '····']
  let i = 0
  const interval = setInterval(() => {
    readline.cursorTo(process.stdout, 0)
    process.stdout.write(`${COLOR.info(message)} ${spins[i % spins.length]}`)
    i++
  }, 300)

  try {
    await task()
  } catch (error) {
    clearInterval(interval)
    throw error
  }

  clearInterval(interval)
  readline.cursorTo(process.stdout, 0)
  readline.clearLine(process.stdout, 0)
  console.log(`${COLOR.info(message)} ${chalk.green.bold('✓')}`)
}

// Vérifie si un dossier doit être ignoré
function shouldSkipDir(dirName) {
  return SKIP_DIRS.has(dirName)
}

// Vérifie si un chemin contient le dossier spécial
async function containsSpecialDir(dirPath, specialDir) {
  try {
    const items = await fs.promises.readdir(dirPath, { withFileTypes: true })
    for (const item of items) {
      if (item.isDirectory()) {
        if (item.name === specialDir) {
          return true
        }
        if (!shouldSkipDir(item.name)) {
          const subPath = path.join(dirPath, item.name)
          const hasSpecial = await containsSpecialDir(subPath, specialDir)
          if (hasSpecial) return true
        }
      }
    }
  } catch (error) {
    // Ignorer les erreurs de permission
    return false
  }
  return false
}

// Fonction générique pour afficher l'arborescence
async function treeview(
  dir,
  prefix = '',
  markdownPrefix = '',
  isRoot = true,
  isMarkdown = false,
  isSpecial = false,
  specialDir = ''
) {
  let output = ''

  try {
    const items = await fs.promises.readdir(dir, { withFileTypes: true })
    const dirs = []
    const files = []

    // Séparation des dossiers et fichiers
    for (const item of items) {
      if (item.isDirectory()) dirs.push(item)
      else files.push(item)
    }

    // Tri alphabétique
    dirs.sort((a, b) => a.name.localeCompare(b.name))
    files.sort((a, b) => a.name.localeCompare(b.name))

    // Affichage des répertoires
    for (const item of dirs) {
      const isCurrentSpecial = item.name === specialDir
      const shouldSkip = shouldSkipDir(item.name)

      // En mode spécial, vérifier si ce dossier contient le dossier recherché
      if (isSpecial && !isCurrentSpecial && !shouldSkip) {
        const subPath = path.join(dir, item.name)
        if (!(await containsSpecialDir(subPath, specialDir))) continue
      }

      // Si le dossier doit être ignoré, on l'affiche mais sans explorer son contenu
      if (shouldSkip) {
        // En mode spécial, ne pas afficher les dossiers à ignorer qui ne contiennent pas le dossier recherché
        if (isSpecial) {
          const subPath = path.join(dir, item.name)
          if (!(await containsSpecialDir(subPath, specialDir))) continue
        }
        if (isMarkdown) output += `${markdownPrefix}- ${item.name}/\n`
        else
          console.log(`${prefix}${chalk.blue.bold('├── ' + item.name + '/')}`)
        continue
      }

      // Détermination de la couleur
      const itemColor = isCurrentSpecial ? COLOR.special : COLOR.dir

      if (isMarkdown) output += `${markdownPrefix}- ${item.name}/\n`
      else console.log(`${prefix}${itemColor('├── ' + item.name + '/')}`)

      // Traitement du sous-dossier
      const subOutput = await treeview(
        path.join(dir, item.name),
        prefix + '│   ',
        markdownPrefix + '    ',
        false,
        isMarkdown,
        isSpecial && !isCurrentSpecial,
        specialDir
      )
      if (isMarkdown) output += subOutput
    }

    // Affichage des fichiers (sauf à la racine en mode spécial)
    if (!(isRoot && isSpecial)) {
      for (const file of files) {
        if (isMarkdown) output += `${markdownPrefix}- ${file.name}\n`
        else console.log(`${prefix}${COLOR.file('├── ' + file.name)}`)
      }
    }
  } catch (error) {
    console.error(
      `${chalk.red('Erreur lors de la lecture de')} ${dir}: ${error.message}`
    )
  }

  return output
}

// Fonction principale avec import asynchrone de clipboardy
async function main() {
  // Import dynamique pour clipboardy v5+
  clipboardy = await import('clipboardy')

  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  })

  rl.question(
    `Choisissez le type d'affichage :
1. Oui (afficher tout le contenu de public)
2. Non (afficher seulement le nom du dossier public)
3. Détail d'un dossier en particulier
Votre choix (1/2/3) : `,
    async (publicChoice) => {
      try {
        let specialDir = ''
        if (publicChoice === '1') {
          SKIP_DIRS.delete('public')
          console.log(`Détail du dossier public: ${chalk.blue.bold('INCLUS')}`)
        } else if (publicChoice === '3') {
          specialDir = await new Promise((resolve) => {
            rl.question(
              'Entrez le nom du dossier dont vous voulez le détail : ',
              resolve
            )
          })
          console.log(
            `Affichage des branches contenant: ${chalk.yellow.bold(specialDir)}`
          )
          console.log(
            `${chalk.cyan.bold(
              'Note: Les dossiers de dépendances (node_modules, vendor, etc.) sont ignorés'
            )}`
          )
        } else {
          SKIP_DIRS.add('public')
          console.log(`Détail du dossier public: ${chalk.blue.bold('EXCLU')}`)
        }

        const targetDir = process.argv[2] || '.'
        console.log()

        if (publicChoice === '3' && specialDir) {
          console.log(
            `${chalk.blue.bold(
              '=== Arborescence partielle - Dossier: ' + specialDir + ' ==='
            )}`
          )
          console.log() // Ligne vide après le titre
          await showLoadingDots("Analyse de l'arborescence", async () => {
            await treeview(targetDir, '', '', true, false, true, specialDir)
          })
          console.log() // Ligne vide après l'arborescence

          let markdownOutput = `# Arborescence partielle - Dossier: ${specialDir}\n\n\`\`\`\n.\n`
          await showLoadingDots(
            'Génération de la sortie Markdown',
            async () => {
              markdownOutput += await treeview(
                targetDir,
                '',
                '',
                true,
                true,
                true,
                specialDir
              )
            }
          )
          markdownOutput += '```\n'

          // Correction pour clipboardy v5+ (utilise .default)
          await clipboardy.default.write(markdownOutput)
          console.log(
            `${chalk.cyan.bold(
              'La sortie Markdown a été copiée dans le presse-papiers !'
            )}`
          )
        } else {
          console.log(`${chalk.blue.bold('=== Arborescence colorisée ===')}`)
          console.log() // Ligne vide après le titre
          await showLoadingDots("Analyse de l'arborescence", async () => {
            await treeview(targetDir, '', '', true, false, false, specialDir)
          })
          console.log() // Ligne vide après l'arborescence

          let markdownOutput = `# Arborescence du projet\n\n\`\`\`\n.\n`
          await showLoadingDots(
            'Génération de la sortie Markdown',
            async () => {
              markdownOutput += await treeview(
                targetDir,
                '',
                '',
                true,
                true,
                false,
                specialDir
              )
            }
          )
          markdownOutput += '```\n'

          // Correction pour clipboardy v5+ (utilise .default)
          await clipboardy.default.write(markdownOutput)
          console.log(
            `${chalk.cyan.bold(
              'La sortie Markdown a été copiée dans le presse-papiers !'
            )}`
          )
        }

        rl.close()
      } catch (error) {
        console.error(`${chalk.red('Erreur fatale:')} ${error.message}`)
        console.error(error.stack)
        rl.close()
        process.exit(1)
      }
    }
  )
}

// Lancement de la fonction principale
main().catch((error) => {
  console.error(`${chalk.red("Erreur d'initialisation:")} ${error.message}`)
  process.exit(1)
})
