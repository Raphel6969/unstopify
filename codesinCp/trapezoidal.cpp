#include <iostream>
using namespace std;

double f(double x) { return x * x; }

int main() {
  double a, b, h, sum, integral;
  int n;

  cout << "Enter uppar and lower limtis: " << endl;
  cin >> a >> b;

  cout << "Enter number of intervals: " << endl;
  cin >> n;

  if (n <= 0) {
    cout << "number of intervals should be greater" << endl;
    return 0;
  }

  h = (b - a) / n;
  sum = f(a) + f(b);

  for (int i = 1; i < n; i++) {
    sum += 2 * f(a + i * h);
  }

  integral += (h / 2) * sum;

  cout << "Approximate integral: " << integral << endl;
  return 0;
}
