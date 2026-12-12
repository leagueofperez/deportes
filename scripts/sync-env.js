import fs from 'node:fs'
import path from 'node:path'

const ENV_FILE = '.env'
const EXAMPLE_FILE = '.env.example'

const updateEnvFile = (filepath, varName, minifiedValue) => {
  const fullPath = path.resolve(process.cwd(), filepath)
  // El valor se escribe entre comillas simples. Los apóstrofes del JSON se
  // serializan como \u0027 antes de llegar aquí, de modo que dotenv no corte
  // el valor (por ejemplo, en cadenas que también contienen #).
  const newLine = `${varName}='${minifiedValue}'`

  if (!fs.existsSync(fullPath)) {
    fs.writeFileSync(fullPath, `${newLine}\n`, 'utf8')
    console.log(`Creado ${filepath} con ${varName}.`)
    return
  }

  const content = fs.readFileSync(fullPath, 'utf8')
  const lineEnding = content.includes('\r\n') ? '\r\n' : '\n'
  const lines = content.split(/\r?\n/)

  let updated = false
  const regex = new RegExp(`^\\s*${varName}\\s*=`)

  const newLines = lines.map((line) => {
    if (regex.test(line)) {
      updated = true
      return newLine
    }
    return line
  })

  // Si la variable no existía, la añade antes del salto de línea final
  if (!updated) {
    if (newLines.length > 0 && newLines[newLines.length - 1] === '') {
      newLines.splice(newLines.length - 1, 0, newLine)
    } else {
      newLines.push(newLine)
    }
  }

  fs.writeFileSync(fullPath, newLines.join(lineEnding), 'utf8')
  console.log(`Actualizado ${filepath} correctamente.`)
}

// IIFE principal
;(() => {
  const [, , jsonFile, varName] = process.argv

  if (!jsonFile || !varName) {
    console.error('Error: Faltan argumentos.')
    console.error('Uso: node sync-env.js <ruta-fichero.json> <NOMBRE_VARIABLE>')
    process.exit(1)
  }

  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(varName)) {
    console.error(
      'Error: El nombre de la variable solo puede contener letras, números y guiones bajos, y no puede empezar por un número.'
    )
    process.exit(1)
  }

  const jsonPath = path.resolve(process.cwd(), jsonFile)

  if (!fs.existsSync(jsonPath)) {
    console.error(`Error: No se encuentra el archivo '${jsonFile}'.`)
    process.exit(1)
  }

  let parsedData
  try {
    const rawData = fs.readFileSync(jsonPath, 'utf8')
    parsedData = JSON.parse(rawData)
  } catch (error) {
    console.error(`Error de sintaxis en '${jsonFile}':`, error.message)
    process.exit(1)
  }

  // Minifica el JSON. Los apóstrofes se escriben como \u0027 para que dotenv
  // pueda leer el valor entre comillas simples sin cortarlo.
  const minifiedJson = JSON.stringify(parsedData).replace(/'/g, '\\u0027')

  // 1. Siempre actualizamos primero el .env.example
  updateEnvFile(EXAMPLE_FILE, varName, minifiedJson)

  // 2. Comprobamos si existe .env; si no, copiamos el .env.example ya actualizado
  const envPath = path.resolve(process.cwd(), ENV_FILE)
  const examplePath = path.resolve(process.cwd(), EXAMPLE_FILE)

  if (!fs.existsSync(envPath)) {
    fs.copyFileSync(examplePath, envPath)
    console.log(
      `No existía ${ENV_FILE}. Creada copia exacta desde ${EXAMPLE_FILE}.`
    )
  } else {
    updateEnvFile(ENV_FILE, varName, minifiedJson)
  }
})()
