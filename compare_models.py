
import sys
from paddleocr import FormulaRecognition
from time import perf_counter

name = sys.argv[1] if len(sys.argv) > 1 else "PP-FormulaNet-S"

print(f"Модель: {name}")

model = FormulaRecognition(
    model_name=name,
    device="cpu",
    cpu_threads=4
)

start = perf_counter()

results = model.predict(
    input="mathflow-fraction-test.png",
    batch_size=1
)

for result in results:
    result.print()

print(f"Время: {perf_counter() - start:.2f} сек.")
