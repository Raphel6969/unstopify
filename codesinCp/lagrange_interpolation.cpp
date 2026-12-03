#include <cmath>
#include <iostream>

using namespace std;

int main() {
  int n;
  double x[20], y[20], xp, result = 0;

  cout << "Enter number of data points: " << endl;
  cin >> n;

  if (n < 1 || n > 20) {
    cout << "Invalid number of points" << endl;
    return 0;
  }

  cout << "Enter each x and y value: " << endl;
  for (int i = 0; i < n; i++)
    cin >> x[i] >> y[i];

  cout << "Enter the x value to interpolate: ";
  cin >> xp;

  for (int i = 0; i < n; i++) {
    double term = y[i];
    for (int j = 0; j < n; j++) {
      if (i != j) {
        if (fabs(x[i] - x[j]) < 1e-12) {
          cout << "All x must be distinct" << endl;
          return 0;
        }
        term *= (xp - x[j]) / (x[i] - x[j]);
      }
    }
    result += term;
  }

  cout << "Interpolated Value: " << result << endl;
  return 0;
}
