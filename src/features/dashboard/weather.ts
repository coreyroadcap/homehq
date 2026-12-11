export function hourlyWeatherFixture(localHour: number) {
  const sampleTemperatures = [48, 47, 46, 46, 45, 45, 46, 49, 52, 55, 58, 60, 62, 64, 65, 65, 63, 61, 58, 55, 53, 52, 50, 49]
  const sampleRain = [10, 10, 10, 10, 15, 15, 20, 25, 35, 40, 55, 60, 45, 35, 20, 15, 15, 10, 10, 10, 10, 10, 10, 10]
  return Array.from({ length: 6 }, (_, index) => {
    const hour = (localHour + index) % 24
    return { hour, temperature: sampleTemperatures[hour], rain: sampleRain[hour] }
  })
}
