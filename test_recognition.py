
from paddleocr import FormulaRecognition
from time import perf_counter

print("Загрузка нейросети...")

model = FormulaRecognition(
    model_name="PP-FormulaNet-S",
    device="cpu",
    cpu_threads=4
)

print("Модель загружена!")

start = perf_counter()

results = model.predict(
    input="formula.png",
    batch_size=1
)

for result in results:
    result.print()

print(f"Время распознавания: {perf_counter() - start:.2f} сек.")
